begin;
create function pg_temp.afirma(ok boolean,msg text) returns void language plpgsql as $fn$
begin if ok is distinct from true then raise exception 'FALHOU: %',msg; end if; raise notice 'ok: %',msg; end $fn$;
create function pg_temp.recusa(cmd text,msg text) returns void language plpgsql as $fn$
begin
 begin execute cmd; exception when insufficient_privilege then raise notice 'ok: %',msg; return; end;
 raise exception 'FALHOU: aceitou %',msg;
end $fn$;
insert into public.lojas(id,nome,slug) values ('eb000000-0000-0000-0000-000000000001','Nano guard A','nano-guard-a'),('eb000000-0000-0000-0000-000000000002','Nano guard B','nano-guard-b');
insert into public.produtos(loja_id,bling_id,sku,nome,situacao,preco,estoque,publicado) values ('eb000000-0000-0000-0000-000000000001','123','NANO-G1','Original','A',99,3,false),('eb000000-0000-0000-0000-000000000002','123','NANO-G1','Outra','A',88,2,false);
insert into public.nano_lifecycle_checkpoint(loja_id,habilitado) values ('eb000000-0000-0000-0000-000000000001',true),('eb000000-0000-0000-0000-000000000002',false);
set local role service_role;
select pg_temp.recusa($t$update public.produtos set nome='Direto' where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'update técnico direto bloqueado sem reserva');
select pg_temp.recusa($t$update public.produtos set estoque=0 where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'estoque direto bloqueado');
select pg_temp.recusa($t$update public.produtos set preco=1 where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'preço direto bloqueado');
select pg_temp.recusa($t$insert into public.produtos(loja_id,bling_id,sku,nome) values ('eb000000-0000-0000-0000-000000000001','456','NANO-G2','Direto')$t$,'insert direto bloqueado');
select pg_temp.recusa($t$delete from public.produtos where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'delete físico bloqueado');
select pg_temp.recusa($t$update public.produtos set bling_id='999' where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'mudança de identidade bloqueada');
select pg_temp.recusa($t$update public.produtos set loja_id='eb000000-0000-0000-0000-000000000001' where loja_id='eb000000-0000-0000-0000-000000000002'$t$,'movimento para loja protegida bloqueado');
update public.produtos set publicado=true,protegido_por_nf=true where loja_id='eb000000-0000-0000-0000-000000000001';
select pg_temp.afirma((select publicado and protegido_por_nf from public.produtos where loja_id='eb000000-0000-0000-0000-000000000001'),'publicação e proteção fiscal existentes preservadas');
update public.produtos set nome='Outra permitida' where loja_id='eb000000-0000-0000-0000-000000000002';
select pg_temp.afirma((select nome='Outra permitida' from public.produtos where loja_id='eb000000-0000-0000-0000-000000000002'),'loja desabilitada mantém sync legado');
select pg_temp.afirma(public.nano_lifecycle_reservar('eb000000-0000-0000-0000-000000000001','eb100000-0000-0000-0000-000000000001')->>'geracao'='1','reserva adquirida');
select pg_temp.recusa($t$update public.produtos set nome='Direto com reserva' where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'reserva ativa sem marcador não permite upsert direto');
select set_config('nano.lifecycle_fence','eb000000-0000-0000-0000-000000000001:eb100000-0000-0000-0000-000000000001:1',true);
select pg_temp.recusa($t$update public.produtos set nome='Marcador falsificado' where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'marcador válido não substitui papel autorizado');
select set_config('nano.lifecycle_fence','',true);
select pg_temp.recusa($t$update public.nano_lifecycle_checkpoint set habilitado=false where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'serviço não desativa barreira por update direto');
select pg_temp.afirma(not pg_has_role('service_role','nano_lifecycle_escritor','MEMBER'),'serviço não é membro do papel interno');
select pg_temp.afirma(not pg_has_role('authenticated','nano_lifecycle_escritor','MEMBER') and not pg_has_role('anon','nano_lifecycle_escritor','MEMBER'),'usuários não são membros do papel interno');
select pg_temp.afirma(not has_function_privilege('anon','nano_lifecycle_interno.nano_lifecycle_gravar_espelho(uuid,uuid,bigint,jsonb)','execute') and not has_function_privilege('authenticated','public.nano_lifecycle_gravar_espelho(uuid,uuid,bigint,jsonb)','execute'),'RPCs sem acesso público');
select pg_temp.afirma(not has_table_privilege('nano_lifecycle_escritor','public.produtos','delete') and not has_column_privilege('nano_lifecycle_escritor','public.produtos','protegido_por_nf','update'),'papel sem exclusão ou alteração fiscal');
select pg_temp.afirma(public.nano_lifecycle_gravar_espelho('eb000000-0000-0000-0000-000000000001','eb100000-0000-0000-0000-000000000001',1,'[{"loja_id":"eb000000-0000-0000-0000-000000000001","bling_id":"123","sku":"NANO-G1","nome":"Protegido","preco":99,"estoque":3,"situacao":"A","categoria_bling_id":null,"marca":null,"gtin":null,"gtin_tributario":null,"descricao_curta":null,"descricao_complementar":null,"peso_kg":null,"largura_cm":null,"altura_cm":null,"profundidade_cm":null,"unidade":null,"condicao":null,"formato":null,"pai_bling_id":null,"volumes":null,"sincronizado_em":"2026-11-26T12:00:00Z"}]'::jsonb)=1,'RPC integral protegida aceita lote');
select pg_temp.afirma((select nome='Protegido' and preco=99 and estoque=3 and publicado and protegido_por_nf from public.produtos where loja_id='eb000000-0000-0000-0000-000000000001'),'RPC preserva campos do lojista');
select pg_temp.afirma(coalesce(current_setting('nano.lifecycle_fence',true),'')='','marcador limpo após RPC');

-- #576: reproduzir as formas reais de escrita dos três caminhos legados.
-- São contraprovas do guard, não integração de produção.
select pg_temp.recusa($t$insert into public.produtos(loja_id,bling_id,sku,nome,situacao,estoque)
 values ('eb000000-0000-0000-0000-000000000001','123','NANO-G1','Varredura obsoleta','A',0)
 on conflict(loja_id,bling_id) do update set nome=excluded.nome,estoque=excluded.estoque$t$,'#576 cron/manual: upsert direto não contorna reserva');
select pg_temp.recusa($t$update public.produtos set situacao='ausente',publicado=false where loja_id='eb000000-0000-0000-0000-000000000001' and bling_id in ('123')$t$,'#576 varredura: ausência direta bloqueada');
select pg_temp.recusa($t$update public.produtos set situacao='E',publicado=false,sincronizado_em=clock_timestamp() where loja_id='eb000000-0000-0000-0000-000000000001' and bling_id='123'$t$,'#576 webhook: exclusão direta não contorna reserva');
select pg_temp.recusa($t$update public.produtos set marca='Marca alterada' where loja_id='eb000000-0000-0000-0000-000000000001' and bling_id='123' and sku='NANO-G1' and situacao='A' and marca is null and sincronizado_em='2026-11-26T12:00:00Z'::timestamptz$t$,'#576 cadastro confirmado: CAS direto também requer autoridade protegida');
select pg_temp.afirma((select nome='Protegido' and situacao='A' and publicado and protegido_por_nf and marca is null and estoque=3 from public.produtos where loja_id='eb000000-0000-0000-0000-000000000001' and bling_id='123'),'#576 os três caminhos não alteraram o registro protegido');

select pg_temp.recusa($t$update public.produtos set nome='Direto depois da RPC' where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'marcador não vaza para escrita posterior');
select pg_temp.afirma(public.nano_lifecycle_encerrar_reserva('eb000000-0000-0000-0000-000000000001','eb100000-0000-0000-0000-000000000001',1),'reserva encerrada');
select set_config('nano.lifecycle_fence','eb000000-0000-0000-0000-000000000001:eb100000-0000-0000-0000-000000000001:1',true);
select pg_temp.recusa($t$update public.produtos set nome='Fence encerrado' where loja_id='eb000000-0000-0000-0000-000000000001'$t$,'marcador antigo sem fence válido recusado');
select set_config('nano.lifecycle_fence','',true);
reset role;
update public.nano_lifecycle_checkpoint set habilitado=false where loja_id='eb000000-0000-0000-0000-000000000001';
set local role service_role;
update public.produtos set nome='Legado liberado' where loja_id='eb000000-0000-0000-0000-000000000001';
select pg_temp.afirma((select nome='Legado liberado' from public.produtos where loja_id='eb000000-0000-0000-0000-000000000001'),'desativação controlada restaura compatibilidade');
reset role;
select pg_temp.afirma((select not rolcanlogin and not rolbypassrls and not rolsuper and not rolcreaterole from pg_roles where rolname='nano_lifecycle_escritor'),'papel sem login, bypass ou poder administrativo');
rollback;
