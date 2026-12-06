\set ON_ERROR_STOP on
-- Segurança complementar da migration EFETIVA de concessões.
-- Não importa minutas; não modifica a produção. Fixtures revertidas integralmente.
do $$begin
 if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;
 if to_regclass('private.mcp_concessoes') is null then raise exception 'Migration efetiva de concessões ausente';end if;
end$$;
begin;
insert into public.lojas(id,nome,slug) values
 ('fa662000-0000-0000-0000-000000000001','CI META credencial curta','ci-meta-662');
insert into public.usuarios_loja(loja_id,user_id,papel) values
 ('fa662000-0000-0000-0000-000000000001','fa662000-0000-0000-0000-000000000002','lojista');
insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em) values
 ('fa662000-0000-0000-0000-000000000003','fa662000-0000-0000-0000-000000000001','CI chave curta',repeat('6',64),array['propor'],'fa662000-0000-0000-0000-000000000002',clock_timestamp()+interval '5 minutes');
insert into public.pair_dispositivos(id,loja_id,usuario_id,nome,tipo) values
 ('fa662000-0000-0000-0000-000000000004','fa662000-0000-0000-0000-000000000001','fa662000-0000-0000-0000-000000000002','CI dispositivo','agente_externo');
insert into public.pair_sessoes(id,loja_id,usuario_id,dispositivo_id,token_hash,sal_hash,escopos,expira_em,limite_ate,recurso,oauth_cliente_hash) values
 ('fa662000-0000-0000-0000-000000000005','fa662000-0000-0000-0000-000000000001','fa662000-0000-0000-0000-000000000002','fa662000-0000-0000-0000-000000000004',repeat('7',64),repeat('8',64),array['mcp:propor'],clock_timestamp()+interval '6 minutes',clock_timestamp()+interval '9 minutes','conector-mcp',repeat('9',64));
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values
 ('fa662000-0000-0000-0000-000000000006','fa662000-0000-0000-0000-000000000001','66201','CI-662-A','Fixture MCP','A'),
 ('fa662000-0000-0000-0000-000000000007','fa662000-0000-0000-0000-000000000001','66202','CI-662-B','Fixture OAuth','A');
set local role service_role;
do $teste$
declare
 l constant uuid:='fa662000-0000-0000-0000-000000000001';
 u constant uuid:='fa662000-0000-0000-0000-000000000002';
 k constant uuid:='fa662000-0000-0000-0000-000000000003';
 s constant uuid:='fa662000-0000-0000-0000-000000000005';
 p constant uuid:='fa662000-0000-0000-0000-000000000006';
 q constant uuid:='fa662000-0000-0000-0000-000000000007';
 a text:='mcp:'||k; b text:='oauth:'||s;
 prev jsonb; r jsonb; t uuid; tq uuid; g uuid; gq uuid;
 prazo timestamptz; teto timestamptz;
begin
 if current_user <> 'service_role' then raise exception 'Papel efetivo incorreto';end if;
 prev:=public.mcp_concessao_previa(l,u,a,array[p])->'tarefas';
 if jsonb_array_length(prev) is distinct from 1 then raise exception 'Prévia MCP recusada';end if;
 t:=(prev->0->>'tarefa_id')::uuid;
 r:=public.mcp_concessao_confirmar(l,u,a,prev,array['codigo:oem'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão MCP recusada: %',r;end if;
 g:=(r->>'concessao_id')::uuid;
 select least(k1.expira_em,c.valido_ate) into teto from public.loja_mcp_chaves k1 cross join private.mcp_concessoes c where k1.id=k and c.id=g;
 r:=public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-662-A');
 if r->>'ok' is distinct from 'true' then raise exception 'Reserva MCP de credencial vigente recusada: %',r;end if;
 prazo:=(r->>'prazo_em')::timestamptz;
 if prazo is null or teto is null or prazo>teto then raise exception 'Lease MCP excede validade da credencial: % > %',prazo,teto;end if;
 if (select lease_ate from public.enriquecimento_tarefas where id=t) is distinct from prazo then raise exception 'Lease persistida divergente';end if;
 r:=public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-662-A');
 if r->>'ok' is distinct from 'true' or (r->>'prazo_em')::timestamptz is distinct from prazo then raise exception 'Retry renovou lease MCP';end if;
 raise notice 'ok META credencial: lease MCP limitada e retry idempotente';
 -- Revogação não pode permitir proposta/conclusão; histórico fica preservado.
 r:=public.mcp_concessao_revogar(l,u,g);
 if r->>'ok' is distinct from 'true' then raise exception 'Revogação recusada';end if;
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',jsonb_build_object('p_loja',l,'p_produto',p,'p_bling_id','66201','p_sku','CI-662-A','p_tipo','oem','p_valor','CI-662-NAO-GRAVAR','p_fonte','Manual sintético CI','p_confianca',0.5))->>'ok'='true'
 or public.mcp_concluir_reserva(l,a,t,1,'propostas')->>'ok'='true'
 or exists(select 1 from public.produto_codigos where loja_id=l and produto_id=p and valor='CI-662-NAO-GRAVAR') then raise exception 'Revogação não bloqueou gravação/conclusão';end if;
 raise notice 'ok META credencial: revogação bloqueia proposta e conclusão';
end $teste$;
reset role;
-- Expiração sintética da primeira lease exclusivamente para liberar a loja.
update public.enriquecimento_tarefas set lease_ate=clock_timestamp()-interval '1 second'
 where loja_id='fa662000-0000-0000-0000-000000000001' and produto_id='fa662000-0000-0000-0000-000000000006';
set local role service_role;
do $oauth$
declare
 l constant uuid:='fa662000-0000-0000-0000-000000000001';
 u constant uuid:='fa662000-0000-0000-0000-000000000002';
 s constant uuid:='fa662000-0000-0000-0000-000000000005';
 q constant uuid:='fa662000-0000-0000-0000-000000000007';
 b text:='oauth:'||s;
 prev jsonb; r jsonb; tq uuid; gq uuid; prazo timestamptz; teto timestamptz;
begin
 prev:=public.mcp_concessao_previa(l,u,b,array[q])->'tarefas';
 if jsonb_array_length(prev) is distinct from 1 then raise exception 'Prévia OAuth recusada';end if;
 tq:=(prev->0->>'tarefa_id')::uuid;
 r:=public.mcp_concessao_confirmar(l,u,b,prev,array['codigo:oem'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão OAuth recusada: %',r;end if;
 gq:=(r->>'concessao_id')::uuid;
 select least(ps.expira_em,ps.limite_ate,c.valido_ate) into teto from public.pair_sessoes ps cross join private.mcp_concessoes c where ps.id=s and c.id=gq;
 r:=public.mcp_reservar_tarefa_individual(l,b,tq,q,'CI-662-B');
 if r->>'ok' is distinct from 'true' then raise exception 'Reserva OAuth vigente recusada: %',r;end if;
 prazo:=(r->>'prazo_em')::timestamptz;
 if prazo is null or teto is null or prazo>teto then raise exception 'Lease OAuth excede credencial/sessão: % > %',prazo,teto;end if;
 if (select lease_ate from public.enriquecimento_tarefas where id=tq) is distinct from prazo then raise exception 'Lease OAuth persistida divergente';end if;
 r:=public.mcp_reservar_tarefa_individual(l,b,tq,q,'CI-662-B');
 if r->>'ok' is distinct from 'true' or (r->>'prazo_em')::timestamptz is distinct from prazo then raise exception 'Retry renovou lease OAuth';end if;
 raise notice 'ok META credencial: lease OAuth limitada por sessão e concessão';
end $oauth$;
reset role;
rollback;
