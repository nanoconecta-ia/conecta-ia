-- Somente CI descartável. Fixture e mutações revertidas.
begin;
create function pg_temp.afirma(ok boolean,msg text) returns void language plpgsql as $fn$
begin if ok is distinct from true then raise exception 'FALHOU CAS #576: %',msg; end if; raise notice 'ok CAS #576: %',msg; end $fn$;
create function pg_temp.recusa(cmd text,msg text) returns void language plpgsql as $fn$
begin
 begin execute cmd; exception when insufficient_privilege or invalid_parameter_value then raise notice 'ok CAS #576: %',msg; return; end;
 raise exception 'FALHOU CAS #576: aceitou %',msg;
end $fn$;
insert into public.lojas(id,nome,slug) values ('e5780000-0000-0000-0000-000000000001','CAS A','cas-576-a'),('e5780000-0000-0000-0000-000000000002','CAS B','cas-576-b');
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque,publicado,protegido_por_nf,sincronizado_em) values
 ('e5782000-0000-0000-0000-000000000001','e5780000-0000-0000-0000-000000000001','123','CAS-576','Original','A',99,3,true,true,'2026-12-01T00:00:00Z'),
 ('e5782000-0000-0000-0000-000000000002','e5780000-0000-0000-0000-000000000002','123','CAS-576','Outra','A',88,2,false,false,'2026-12-01T00:00:00Z');
insert into public.nano_lifecycle_checkpoint(loja_id,habilitado) values ('e5780000-0000-0000-0000-000000000001',true),('e5780000-0000-0000-0000-000000000002',true);
set local role service_role;
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb)$t$,'sem reserva recusado');
select pg_temp.afirma(public.nano_lifecycle_reservar('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001')->>'geracao'='1','reserva inicial');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste","preco":1}'::jsonb)$t$,'preço extra recusado');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste","estoque":0}'::jsonb)$t$,'estoque extra recusado');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste","publicado":true}'::jsonb)$t$,'publicação extra recusada');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste","sku":"OUTRO"}'::jsonb)$t$,'SKU extra recusado');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb)$t$,'snapshot incompleto recusado');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":null,"preco":99}'::jsonb,'{"marca":"Marca Teste"}'::jsonb)$t$,'snapshot com campo extra recusado');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":null}'::jsonb)$t$,'patch nulo recusado');
select pg_temp.afirma(not public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000002','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb),'produto de outra loja não encontrado');
select pg_temp.afirma(not public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','999','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb),'ID Bling divergente');
select pg_temp.afirma(not public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','OUTRO','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb),'SKU divergente');
select pg_temp.afirma(not public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-11-30T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb),'snapshot temporal obsoleto recusado');
select pg_temp.afirma(public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb),'CAS confirmado com timestamp equivalente');
select pg_temp.afirma((select marca='Marca Teste' and nome='Original' and preco=99 and estoque=3 and publicado and protegido_por_nf and sincronizado_em='2026-12-01T00:00:00Z'::timestamptz from public.produtos where id='e5782000-0000-0000-0000-000000000001'),'somente marca alterada');
select pg_temp.afirma(not public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":null,"sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Marca Teste"}'::jsonb),'snapshot antigo não sobrescreve campo atualizado');
select pg_temp.afirma((select marca is null and nome='Outra' from public.produtos where id='e5782000-0000-0000-0000-000000000002'),'outra loja intacta');
select pg_temp.afirma(coalesce(current_setting('nano.lifecycle_fence',true),'')='','marcador limpo');
select pg_temp.afirma(public.nano_lifecycle_encerrar_reserva('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1),'encerra titular');
select pg_temp.afirma(public.nano_lifecycle_reservar('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000002')->>'geracao'='2','nova geração');
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000001',1,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":"Marca Teste","sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Obsoleta"}'::jsonb)$t$,'geração antiga recusada');
reset role;
update public.nano_lifecycle_reserva set expira_em=clock_timestamp()-interval '1 second' where loja_id='e5780000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.recusa($t$select public.nano_lifecycle_cadastro_cas('e5780000-0000-0000-0000-000000000001','e5781000-0000-0000-0000-000000000002',2,'e5782000-0000-0000-0000-000000000001','123','CAS-576','{"marca":"Marca Teste","sincronizado_em":"2026-12-01T00:00:00Z"}'::jsonb,'{"marca":"Vencida"}'::jsonb)$t$,'reserva vencida recusada');
reset role;
select pg_temp.afirma(not has_function_privilege('anon','public.nano_lifecycle_cadastro_cas(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb)','execute') and not has_function_privilege('authenticated','public.nano_lifecycle_cadastro_cas(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb)','execute'),'RPC não acessível a usuários');
select pg_temp.afirma((select not rolbypassrls and not rolcanlogin and not rolsuper from pg_roles where rolname='nano_lifecycle_escritor'),'escritor interno restrito');
rollback;
