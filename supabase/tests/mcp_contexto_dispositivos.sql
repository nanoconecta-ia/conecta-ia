-- Banco descartável; nenhuma credencial ou operação real.
begin;
create or replace function public.afirma(ok boolean,msg text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'FALHOU: %',msg;end if;raise notice 'ok: %',msg;end $$;
insert into public.lojas(id,nome,slug) values('aaaaaaaa-0000-0000-0000-000000000001','Loja A','contexto-a'),('bbbbbbbb-0000-0000-0000-000000000002','Loja B','contexto-b');
insert into public.usuarios_loja(loja_id,user_id,papel) values
('aaaaaaaa-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','lojista'),
('aaaaaaaa-0000-0000-0000-000000000001','22222222-2222-2222-2222-222222222222','lojista'),
('bbbbbbbb-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','lojista');
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values
('33333333-3333-3333-3333-333333333333','aaaaaaaa-0000-0000-0000-000000000001','1','SIM-A','A','A'),
('44444444-4444-4444-4444-444444444444','bbbbbbbb-0000-0000-0000-000000000002','1','SIM-B','B','A');
insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo) values('55555555-5555-5555-5555-555555555555','aaaaaaaa-0000-0000-0000-000000000001','33333333-3333-3333-3333-333333333333','juntas-retentores');
select public.afirma(not has_table_privilege('authenticated','private.mcp_contextos_dispositivos','select') and not has_table_privilege('authenticated','private.mcp_contextos_dispositivos','update'),'sem acesso direto');
select public.afirma((select relrowsecurity from pg_class where oid='private.mcp_contextos_dispositivos'::regclass),'RLS ativa');
select public.afirma(not has_function_privilege('anon','public.mcp_contexto_dispositivo_ler(uuid,text)','execute') and not has_function_privilege('anon','public.mcp_contexto_dispositivo_gravar(uuid,text,bigint,jsonb)','execute'),'anon sem RPC');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111"}',true);
select set_config('teste.ctx','{"busca":"SIM-A","filtro":"todos","modo":"texto","lote":10,"produtos":["33333333-3333-3333-3333-333333333333"],"ficha":"33333333-3333-3333-3333-333333333333","tarefas":[{"produto":"33333333-3333-3333-3333-333333333333","id":"55555555-5555-5555-5555-555555555555"}]}',true);
select public.afirma(public.mcp_contexto_dispositivo_ler('aaaaaaaa-0000-0000-0000-000000000001','fila')->>'revisao'='0','contexto vazio');
select public.afirma(public.mcp_contexto_dispositivo_gravar('aaaaaaaa-0000-0000-0000-000000000001','fila',0,current_setting('teste.ctx')::jsonb)->>'revisao'='1','primeiro dispositivo grava');
select public.afirma(public.mcp_contexto_dispositivo_ler('aaaaaaaa-0000-0000-0000-000000000001','fila')#>>'{contexto,produtos,0}'='33333333-3333-3333-3333-333333333333','segundo dispositivo lê seleção');
select public.afirma(public.mcp_contexto_dispositivo_gravar('aaaaaaaa-0000-0000-0000-000000000001','fila',0,current_setting('teste.ctx')::jsonb)->>'motivo'='conflito','versão antiga não sobrescreve');
select public.afirma(public.mcp_contexto_dispositivo_ler('bbbbbbbb-0000-0000-0000-000000000002','fila')->>'revisao'='0','isolamento de loja');
select public.afirma(public.mcp_contexto_dispositivo_ler('aaaaaaaa-0000-0000-0000-000000000001','catalogo')->>'revisao'='0','isolamento de tela');
do $$begin
 begin perform public.mcp_contexto_dispositivo_gravar('bbbbbbbb-0000-0000-0000-000000000002','fila',0,current_setting('teste.ctx')::jsonb);raise exception 'FALHOU produto cruzado';exception when insufficient_privilege then null;end;
 begin perform public.mcp_contexto_dispositivo_gravar('aaaaaaaa-0000-0000-0000-000000000001','fila',1,current_setting('teste.ctx')::jsonb||'{"token":"sintetico"}');raise exception 'FALHOU aceitou token';exception when invalid_parameter_value then null;end;
 begin perform public.mcp_contexto_dispositivo_gravar('aaaaaaaa-0000-0000-0000-000000000001','fila',1,jsonb_set(current_setting('teste.ctx')::jsonb,'{tarefas,0,id}','"66666666-6666-6666-6666-666666666666"'));raise exception 'FALHOU tarefa inexistente';exception when insufficient_privilege then null;end;
end$$;
select public.afirma(true,'campos extras, produto cruzado e tarefa falsa recusados');
select set_config('request.jwt.claims','{"sub":"22222222-2222-2222-2222-222222222222"}',true);
select public.afirma(public.mcp_contexto_dispositivo_ler('aaaaaaaa-0000-0000-0000-000000000001','fila')->>'revisao'='0','outro lojista não lê rascunho');
do $$begin begin perform public.mcp_contexto_dispositivo_ler('bbbbbbbb-0000-0000-0000-000000000002','fila');raise exception 'FALHOU acesso cruzado';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111"}',true);
select public.afirma(public.mcp_contexto_dispositivo_gravar('aaaaaaaa-0000-0000-0000-000000000001','fila',1,null)->>'revisao'='2','exclusão versionada');
select public.afirma(public.mcp_contexto_dispositivo_gravar('aaaaaaaa-0000-0000-0000-000000000001','fila',1,current_setting('teste.ctx')::jsonb)->>'motivo'='conflito','dispositivo atrasado não revive exclusão');
select public.afirma(public.mcp_contexto_dispositivo_ler('aaaaaaaa-0000-0000-0000-000000000001','fila')->'contexto'='null'::jsonb,'exclusão visível');
select public.afirma(public.mcp_contexto_dispositivo_gravar('aaaaaaaa-0000-0000-0000-000000000001','fila',2,current_setting('teste.ctx')::jsonb)->>'revisao'='3','nova gravação explícita');
reset role;
update private.mcp_contextos_dispositivos set expira_em=now()-interval '1 second';
set local role authenticated;
select public.afirma(public.mcp_contexto_dispositivo_ler('aaaaaaaa-0000-0000-0000-000000000001','fila')->'contexto'='null'::jsonb,'expirado não é recuperável');
reset role;
delete from public.usuarios_loja where loja_id='aaaaaaaa-0000-0000-0000-000000000001' and user_id='11111111-1111-1111-1111-111111111111';
set local role authenticated;
do $$begin begin perform public.mcp_contexto_dispositivo_ler('aaaaaaaa-0000-0000-0000-000000000001','fila');raise exception 'FALHOU acesso revogado';exception when insufficient_privilege then null;end;end$$;
reset role;
select public.afirma((select count(*) from public.enriquecimento_tarefas where id='55555555-5555-5555-5555-555555555555' and status='na_fila')=1,'nenhuma reserva ou tarefa alterada');
rollback;
