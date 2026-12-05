-- PostgreSQL descartável do CI; nenhuma chamada de rede ou ao ERP.
begin;
-- A migração candidata já foi aplicada no bootstrap descartável.
do $preflight$ begin
 if to_regclass('public.produtos_loja_sku') is not null or to_regclass('public.produtos_loja_sku_ativo_uk') is null then raise exception 'migração candidata ausente'; end if;
end $preflight$;
create function pg_temp.afirma(ok boolean,msg text) returns void language plpgsql as $fn$
begin if ok is distinct from true then raise exception 'FALHOU: %',msg; end if; raise notice 'ok #576: %',msg; end $fn$;
create function pg_temp.recusa(cmd text,msg text) returns void language plpgsql as $fn$
begin
 begin execute cmd; exception when insufficient_privilege or raise_exception or unique_violation then raise notice 'ok #576: %',msg; return; end;
 raise exception 'FALHOU: aceitou %',msg;
end $fn$;
insert into public.lojas(id,nome,slug) values ('e5760000-0000-0000-0000-000000000001','CI SKU A','ci-sku-576-a'),('e5760000-0000-0000-0000-000000000002','CI SKU B','ci-sku-576-b');
insert into public.produtos(loja_id,bling_id,sku,nome,situacao,publicado,protegido_por_nf) values
 ('e5760000-0000-0000-0000-000000000001','100','CI001549','Histórico','A',true,true),
 ('e5760000-0000-0000-0000-000000000002','100','CI001549','Outra loja','A',false,false);
insert into public.nano_lifecycle_checkpoint(loja_id,habilitado) values ('e5760000-0000-0000-0000-000000000001',true);
create function pg_temp.linha(i text,s text,st text) returns jsonb language sql as $fn$
select jsonb_build_object('loja_id','e5760000-0000-0000-0000-000000000001','bling_id',i,'sku',s,'nome','Produto CI','situacao',st,'preco',null,'estoque',null,'categoria_bling_id',null,'marca',null,'gtin',null,'gtin_tributario',null,'descricao_curta',null,'descricao_complementar',null,'peso_kg',null,'largura_cm',null,'altura_cm',null,'profundidade_cm',null,'unidade',null,'condicao',null,'formato',null,'pai_bling_id',null,'volumes',null,'sincronizado_em','2026-12-05T08:00:00Z')
$fn$;
set local role service_role;
select pg_temp.afirma(public.nano_lifecycle_reservar('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000001')->>'geracao'='1','reserva geração 1');
select pg_temp.recusa($t$select public.nano_lifecycle_gravar_espelho('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000001',1,jsonb_build_array(pg_temp.linha('101',' ci001549 ','A')))$t$,'segundo ativo recusado mesmo com caixa e espaço diferentes');
select pg_temp.afirma(public.nano_lifecycle_gravar_espelho('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000001',1,jsonb_build_array(pg_temp.linha('100','CI001549','E')))=1,'histórico desativado por ID próprio');
select pg_temp.afirma(public.nano_lifecycle_gravar_espelho('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000001',1,jsonb_build_array(pg_temp.linha('101','CI001549','A'),pg_temp.linha('102','CI001549','E'),pg_temp.linha('103','CI001549','I')))=3,'ativo e históricos coexistem');
select pg_temp.afirma((select count(*)=4 and count(*) filter(where situacao='A')=1 and count(*) filter(where publicado)=0 from public.produtos where loja_id='e5760000-0000-0000-0000-000000000001' and sku='CI001549'),'nenhum histórico perdido ou publicação automática');
select pg_temp.afirma((select protegido_por_nf and situacao='E' from public.produtos where loja_id='e5760000-0000-0000-0000-000000000001' and bling_id='100'),'proteção fiscal do ID antigo preservada');
select pg_temp.recusa($t$select public.nano_lifecycle_gravar_espelho('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000001',1,jsonb_build_array(pg_temp.linha('104','NOVO','A'),pg_temp.linha('105',' novo ','A')))$t$,'dois ativos no mesmo lote recusados integralmente');
select pg_temp.afirma((select count(*)=0 from public.produtos where loja_id='e5760000-0000-0000-0000-000000000001' and bling_id in ('104','105')),'nenhuma gravação parcial');
select pg_temp.afirma(public.nano_lifecycle_encerrar_reserva('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000001',1),'encerra geração 1');
select pg_temp.afirma(public.nano_lifecycle_reservar('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000002')->>'geracao'='2','nova geração monotônica');
select pg_temp.recusa($t$select public.nano_lifecycle_gravar_espelho('e5760000-0000-0000-0000-000000000001','e5761000-0000-0000-0000-000000000001',1,jsonb_build_array(pg_temp.linha('101','CI001549','E')))$t$,'execução obsoleta não desativa o novo ativo');
select pg_temp.afirma((select situacao='A' from public.produtos where loja_id='e5760000-0000-0000-0000-000000000001' and bling_id='101'),'ativo preservado após tentativa obsoleta');
select pg_temp.afirma((select nome='Outra loja' and situacao='A' from public.produtos where loja_id='e5760000-0000-0000-0000-000000000002' and bling_id='100'),'isolamento entre lojas');
reset role;
select pg_temp.recusa('create unique index produtos_loja_sku on public.produtos(loja_id,sku) where sku is not null','reversão antiga recusada quando há históricos repetidos');
select pg_temp.afirma(to_regclass('public.produtos_loja_sku_ativo_uk') is not null,'proteção ativa preservada após tentativa de reversão');
select pg_temp.afirma(not has_function_privilege('anon','public.nano_lifecycle_gravar_espelho(uuid,uuid,bigint,jsonb)','execute') and not has_function_privilege('authenticated','public.nano_lifecycle_gravar_espelho(uuid,uuid,bigint,jsonb)','execute'),'RPC segue privada');
rollback;
do $$ begin
 if to_regclass('public.produtos_loja_sku') is not null or to_regclass('public.produtos_loja_sku_ativo_uk') is null or exists(select 1 from public.lojas where slug in ('ci-sku-576-a','ci-sku-576-b')) then raise exception 'rollback de fixture inválido'; end if;
 raise notice 'ok #576: rollback preservou índice migrado sem dados sintéticos';
end $$;
