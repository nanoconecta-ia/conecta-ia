-- Dados sintéticos, nenhum identificador da loja real. Casos de alias e isolamento.
begin;
create or replace function public.afirma(ok boolean,msg text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FALHOU: %',msg;end if;raise notice 'ok: %',msg;end$$;
insert into public.lojas(id,nome,slug) values ('aa554000-0000-0000-0000-000000000001','Loja A','faceta-alias-a'),('aa554000-0000-0000-0000-000000000002','Loja B','faceta-alias-b');
insert into public.usuarios_loja(loja_id,user_id,papel) values ('aa554000-0000-0000-0000-000000000001','aa554000-0000-0000-0000-000000000003','lojista');
insert into public.marcas(id,loja_id,nome,tipo,status) values
('aa554000-0000-0000-0000-000000000004','aa554000-0000-0000-0000-000000000001','TRIM GO','peca','a_confirmar'),
('aa554000-0000-0000-0000-000000000005','aa554000-0000-0000-0000-000000000002','Outra marca','peca','aprovado');
-- Contagem ativa real reproduzida como fixture (36). MARCA: TRIM GO tem zero ativos no ERP.
-- A primeira fase usa as contagens reais por grafia, a segunda testa todas as sete ativas.
insert into public.produtos(loja_id,bling_id,sku,nome,marca,situacao)
select 'aa554000-0000-0000-0000-000000000001',row_number() over()::text,'FIX-'||row_number() over(),'Peça fixture',f.grafia,'A'
from (values ('Trim Go',2),('TRIM GO',7),('TRIM GO AUTOPARTS',4),('TRIM-GO',2),('TRIMGO',1),('TRIMGO AUTOPARTS',20),
('Trimigo',3),('TRIMIGO',13),('TRIMIGO AUTOPARTS',6),('Pendente',1),('Rejeitada',1),('Alias outra loja',1)) f(grafia,n)
cross join lateral generate_series(1,f.n);
insert into public.marca_aliases(loja_id,marca_id,nome_alias,nome_normalizado,evidencia,estado,revisado_por,revisado_em)
select 'aa554000-0000-0000-0000-000000000001','aa554000-0000-0000-0000-000000000004',g,lower(g),'fixture','aprovado','fixture',now()
from unnest(array['MARCA: TRIM GO','TRIM GO','TRIM GO AUTOPARTS','TRIM-GO','TRIMGO','TRIMGO AUTOPARTS']) g;
insert into public.marca_aliases(loja_id,marca_id,nome_alias,nome_normalizado,estado) values
('aa554000-0000-0000-0000-000000000001','aa554000-0000-0000-0000-000000000004','Pendente','pendente','a_confirmar'),
('aa554000-0000-0000-0000-000000000001','aa554000-0000-0000-0000-000000000004','Rejeitada','rejeitada','rejeitado');
insert into public.marca_aliases(loja_id,marca_id,nome_alias,nome_normalizado,evidencia,estado,revisado_por,revisado_em)
values ('aa554000-0000-0000-0000-000000000002','aa554000-0000-0000-0000-000000000005','Alias outra loja','alias outra loja','fixture','aprovado','fixture',now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aa554000-0000-0000-0000-000000000003"}',true);
select set_config('teste.aliases',public.ma_catalogo_facetas('aa554000-0000-0000-0000-000000000001')::text,true);
select public.afirma(current_setting('teste.aliases')::jsonb->'marcas' @> '[{"id":"marca:aa554000-0000-0000-0000-000000000004","nome":"TRIM GO","total":36}]','grupo aprovado com 36 ativos');
select public.afirma(public.ma_catalogo_facetas('aa554000-0000-0000-0000-000000000001','','texto','marca:aa554000-0000-0000-0000-000000000004')->>'total'='36','filtro canônico encontra 36 produtos');
select public.afirma(current_setting('teste.aliases')::jsonb->'marcas' @> '[{"id":"erp:Trimigo","total":3},{"id":"erp:TRIMIGO","total":13},{"id":"erp:TRIMIGO AUTOPARTS","total":6}]','três grafias TRIMIGO independentes');
select public.afirma(current_setting('teste.aliases')::jsonb->'marcas' @> '[{"id":"erp:Pendente","total":1},{"id":"erp:Rejeitada","total":1},{"id":"erp:Alias outra loja","total":1}]','pendente rejeitado e outra loja não agrupam');
select public.afirma(not (current_setting('teste.aliases')::jsonb->'marcas' @> '[{"id":"marca:aa554000-0000-0000-0000-000000000005"}]'),'marca de outra loja não vaza');
reset role;
insert into public.produtos(loja_id,bling_id,sku,nome,marca,situacao) values ('aa554000-0000-0000-0000-000000000001','900','FIX-900','Peça fixture','MARCA: TRIM GO','A');
set local role authenticated;
select public.afirma(public.ma_catalogo_facetas('aa554000-0000-0000-0000-000000000001','','texto','marca:aa554000-0000-0000-0000-000000000004')->>'total'='37','sétima grafia também agrupa quando ativa');
reset role;
select public.afirma((select status='a_confirmar' and nome='TRIM GO' from public.marcas where id='aa554000-0000-0000-0000-000000000004'),'mestre preservado');
select public.afirma((select count(distinct marca)=7 from public.produtos where loja_id='aa554000-0000-0000-0000-000000000001' and marca in ('MARCA: TRIM GO','Trim Go','TRIM GO','TRIM GO AUTOPARTS','TRIM-GO','TRIMGO','TRIMGO AUTOPARTS')),'grafias originais preservadas');
rollback;
