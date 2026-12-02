-- Fixtures exclusivamente no banco descartável da CI.
begin;
create or replace function public.afirma(ok boolean,msg text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FALHOU: %',msg;end if;raise notice 'ok: %',msg;end$$;
insert into public.lojas(id,nome,slug) values ('aa100000-0000-0000-0000-000000000001','Loja A','faceta-a'),('aa100000-0000-0000-0000-000000000002','Loja B','faceta-b');
insert into public.usuarios_loja(loja_id,user_id,papel) values ('aa100000-0000-0000-0000-000000000001','aa100000-0000-0000-0000-000000000003','lojista');
insert into public.taxonomia_nos(id,perfil_ramo,pai_id,nome,slug,status) values
('aa100000-0000-0000-0000-000000000004','autopecas',null,'Motor fixture','motor-faceta-fixture','proposto'),
('aa100000-0000-0000-0000-000000000005','autopecas','aa100000-0000-0000-0000-000000000004','Cabeçote fixture','cabecote-faceta-fixture','proposto'),
('aa100000-0000-0000-0000-000000000006','autopecas','aa100000-0000-0000-0000-000000000005','Junta fixture','junta-faceta-fixture','proposto');
insert into public.produtos(loja_id,bling_id,sku,nome,marca,situacao) select 'aa100000-0000-0000-0000-000000000001',g::text,'F-'||g,'A produto '||g,'Comum','A' from generate_series(1,105) g;
insert into public.produtos(id,loja_id,bling_id,sku,nome,marca,situacao,taxonomia_no_id) values
('aa100000-0000-0000-0000-000000000007','aa100000-0000-0000-0000-000000000001','106','F-106','Z peça além da página','Marca especial','A','aa100000-0000-0000-0000-000000000006'),
('aa100000-0000-0000-0000-000000000008','aa100000-0000-0000-0000-000000000001','107','F-107','Excluído','Marca excluída','E',null),
('aa100000-0000-0000-0000-000000000009','aa100000-0000-0000-0000-000000000002','1','OUTRA','Outra loja','Marca isolada','A',null);
insert into public.marcas(id,loja_id,nome,tipo,status) values
('aa100000-0000-0000-0000-000000000010','aa100000-0000-0000-0000-000000000001','Montadora fixture','veiculo','aprovado'),
('aa100000-0000-0000-0000-000000000011','aa100000-0000-0000-0000-000000000001','Montadora sem aprovação','veiculo','aprovado'),
('aa100000-0000-0000-0000-000000000012','aa100000-0000-0000-0000-000000000001','Marca especial','peca','aprovado');
insert into public.produto_aplicacoes(loja_id,produto_id,modelo,montadora_origem_id,codigo_oem,status,fonte,coletado_em) values
('aa100000-0000-0000-0000-000000000001','aa100000-0000-0000-0000-000000000007','Modelo fixture','aa100000-0000-0000-0000-000000000010','OEM-FIX-106','aprovado','fixture',now());
insert into public.produto_aplicacoes(loja_id,produto_id,modelo,montadora_origem_id,status) values
('aa100000-0000-0000-0000-000000000001','aa100000-0000-0000-0000-000000000007','Modelo candidato','aa100000-0000-0000-0000-000000000011','a_confirmar');
-- As tabelas são reais do bootstrap; não criar fixtures de schema simplificado.
select public.afirma(to_regclass('public.marca_aliases') is not null and to_regclass('public.marca_identidade_publica') is not null and to_regclass('public.veiculo_midias') is not null,'schema de identidade versionado');
select public.afirma(not has_table_privilege('authenticated','public.marca_aliases','select') and not has_table_privilege('anon','public.veiculo_midias','select') and not has_table_privilege('authenticated','public.marca_identidade_publica','select'),'ACL de identidade preservada');
insert into public.marca_identidade_publica(marca_id,loja_id,logo_png_url,logo_fonte,logo_direitos,status) values
('aa100000-0000-0000-0000-000000000012','aa100000-0000-0000-0000-000000000001','https://fixture.invalid/marca.png','fixture','autorização fixture','aprovado');
insert into public.montadoras(id,nome) values ('aa100000-0000-0000-0000-000000000013','Montadora fixture');
insert into public.modelos(id,montadora_id,nome,categoria) values ('aa100000-0000-0000-0000-000000000014','aa100000-0000-0000-0000-000000000013','Modelo fixture','van');
insert into public.veiculo_midias(loja_id,modelo_id,montadora_id,logo_png_url,logo_fonte,logo_direito_uso,logo_aprovado,status) values
('aa100000-0000-0000-0000-000000000001','aa100000-0000-0000-0000-000000000014','aa100000-0000-0000-0000-000000000013','https://fixture.invalid/montadora.png','fixture','autorização fixture',true,'aprovado');
select public.afirma(not has_function_privilege('anon','public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer)','execute'),'anon não acessa facetas');
select public.afirma(not (select prosecdef from pg_proc where oid='public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer)'::regprocedure),'consulta preserva RLS');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aa100000-0000-0000-0000-000000000003"}',true);
select set_config('teste.facetas',public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001')::text,true);
select public.afirma((current_setting('teste.facetas')::jsonb->>'total')::int=106,'total global ativo sem excluído ou outra loja');
select public.afirma(jsonb_array_length(current_setting('teste.facetas')::jsonb->'ids')=100,'paginação limitada');
select public.afirma(not (current_setting('teste.facetas')::jsonb->'ids' ? 'aa100000-0000-0000-0000-000000000007'),'peça especial fora da primeira página');
select public.afirma(current_setting('teste.facetas')::jsonb->'marcas' @> '[{"id":"erp:Marca especial","total":1,"logo":"https://fixture.invalid/marca.png"}]','marca dinâmica global e mídia autorizada');
select public.afirma(jsonb_array_length(current_setting('teste.facetas')::jsonb->'montadoras')=1 and current_setting('teste.facetas')::jsonb->'montadoras' @> '[{"nome":"Montadora fixture","logo":"https://fixture.invalid/montadora.png"}]','somente aplicação aprovada e logo autorizado');
select public.afirma(jsonb_array_length(current_setting('teste.facetas')::jsonb->'categorias')=3,'cascata de três níveis');
select public.afirma(public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001','','texto','erp:Marca especial','aa100000-0000-0000-0000-000000000010','aa100000-0000-0000-0000-000000000004',0)->'ids'='["aa100000-0000-0000-0000-000000000007"]'::jsonb,'filtros combinados encontram peça além da primeira página');
select public.afirma(public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001','OEM-FIX-106','oem','erp:Marca especial')->>'total'='1','OEM combinado com marca');
select public.afirma(public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001','','texto','erp:Marca excluída')->>'total'='0','excluído não entra na navegação ativa');
-- Contagens disjuntivas: cada faceta ignora somente sua própria seleção.
select set_config('teste.faceta_marca',public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001','','texto','erp:Comum')::text,true);
select public.afirma(current_setting('teste.faceta_marca')::jsonb->>'total'='105','total aplica marca selecionada');
select public.afirma(jsonb_array_length(current_setting('teste.faceta_marca')::jsonb->'marcas')=2,'marca ignora própria seleção para permitir troca');
select public.afirma(jsonb_array_length(current_setting('teste.faceta_marca')::jsonb->'montadoras')=0 and jsonb_array_length(current_setting('teste.faceta_marca')::jsonb->'categorias')=0,'marca estreita outras duas facetas');
select set_config('teste.faceta_montadora',public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001','','texto',null,'aa100000-0000-0000-0000-000000000010')::text,true);
select public.afirma(current_setting('teste.faceta_montadora')::jsonb->>'total'='1' and jsonb_array_length(current_setting('teste.faceta_montadora')::jsonb->'marcas')=1,'montadora estreita marcas');
select set_config('teste.faceta_categoria',public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001','','texto',null,null,'aa100000-0000-0000-0000-000000000005')::text,true);
select public.afirma(current_setting('teste.faceta_categoria')::jsonb->>'total'='1' and jsonb_array_length(current_setting('teste.faceta_categoria')::jsonb->'marcas')=1 and jsonb_array_length(current_setting('teste.faceta_categoria')::jsonb->'montadoras')=1,'categoria estreita marca e montadora');
do $$begin begin perform public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000002');raise exception 'FALHOU outra loja';exception when insufficient_privilege then null;end;end$$;
reset role;
select public.afirma((select count(*) from public.produtos where loja_id='aa100000-0000-0000-0000-000000000001')=107,'consulta não altera produtos');
-- O runner já aplicou a migração antes desta suíte. Reaplica o mesmo arquivo
-- duas vezes, testa os grants e a consulta original, desfaz e reinstala.
\ir ../migrations/20261202121614_ma_catalogo_facetas.sql
\ir ../migrations/20261202121614_ma_catalogo_facetas.sql
select public.afirma(not has_function_privilege('anon','public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer)','execute') and has_function_privilege('authenticated','public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer)','execute') and not has_function_privilege('anon','private.ma_catalogo_logos(uuid)','execute'),'reaplicação mantém grants');
set local role authenticated;
select public.afirma(public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001')=current_setting('teste.facetas')::jsonb,'reaplicação mantém resultado');
reset role;
\ir ../../docs/conector-ia/MA_CATALOGO_FACETAS_REVERSAO.sql
\ir ../../docs/conector-ia/MA_CATALOGO_FACETAS_REVERSAO.sql
select public.afirma(to_regprocedure('public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer)') is null and to_regprocedure('private.ma_catalogo_logos(uuid)') is null,'reversão repetível remove apenas as duas funções');
select public.afirma((select count(*) from public.produtos where loja_id='aa100000-0000-0000-0000-000000000001')=107,'reversão preserva produtos');
\ir ../migrations/20261202121614_ma_catalogo_facetas.sql
set local role authenticated;
select public.afirma(public.ma_catalogo_facetas('aa100000-0000-0000-0000-000000000001')=current_setting('teste.facetas')::jsonb,'reinstalação recupera resultado');
reset role;
rollback;
