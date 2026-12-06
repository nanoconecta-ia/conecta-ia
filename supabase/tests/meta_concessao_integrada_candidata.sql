\set ON_ERROR_STOP on
-- Apenas PostgreSQL descartável. DDL e dados sintéticos revertidos em conjunto.
do $$begin if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;end$$;
begin;
\ir ../../docs/conector-ia/porteiro-concessoes/INFRA_META_555_581.sql
\ir ../../docs/conector-ia/porteiro-concessoes/ESCOPO_META_581.sql
\ir ../../docs/conector-ia/porteiro-concessoes/RESERVA_META_555_581.sql
do $teste$
declare
 l uuid:='fa655000-0000-0000-0000-000000000001'; u uuid:='fa655000-0000-0000-0000-000000000002';
 p uuid:='fa655000-0000-0000-0000-000000000003'; q uuid:='fa655000-0000-0000-0000-000000000004'; z uuid:='fa655000-0000-0000-0000-000000000005';
 k uuid:='fa655000-0000-0000-0000-000000000006'; k2 uuid:='fa655000-0000-0000-0000-000000000007';
 t uuid:='fa655000-0000-0000-0000-000000000008'; tq uuid; tz uuid; g uuid; g2 uuid;
 a text:='mcp:'||k::text; b text:='mcp:'||k2::text;
 r jsonb; prev jsonb; args jsonb; prazo timestamptz;
begin
 insert into public.lojas(id,nome,slug) values(l,'CI concessão integrada','ci-meta-655');
 insert into public.usuarios_loja(loja_id,user_id,papel) values(l,u,'lojista');
 insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em) values
 (k,l,'CI A',repeat('6',64),array['propor'],u,now()+interval '1 hour'),(k2,l,'CI B',repeat('7',64),array['propor'],u,now()+interval '1 hour');
 insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values
 (p,l,'65501','CI-655-A','Fixture A','A'),(q,l,'65502','CI-655-B','Fixture B','A'),(z,l,'65503','CI-655-C','Fixture C','A');
 insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,mcp_agente_autorizado,mcp_autorizado_por,mcp_autorizado_em) values(t,l,p,'mcp:cadastro',a,u,now());
 if public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-655-A')->>'ok'='true' then raise exception 'META concessão: vínculo legado aceito';end if;
 raise notice 'ok META concessão: vínculo legado sem concessão recusado';
 prev:=public.mcp_concessao_previa(l,u,a,array[p])->'tarefas';
 if jsonb_array_length(prev)<>1 or exists(select 1 from private.mcp_concessoes where loja_id=l) then raise exception 'Prévia inválida';end if;
 r:=public.mcp_concessao_confirmar(l,u,a,prev,array['codigo:oem','codigo:cruzado'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão não confirmada: %',r;end if;
 g:=(r->>'concessao_id')::uuid;
 prev:=public.mcp_concessao_previa(l,u,b,array[q])->'tarefas';
 tq:=(prev->0->>'tarefa_id')::uuid;
 r:=public.mcp_concessao_confirmar(l,u,b,prev,array['codigo:oem'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão B não confirmada: %',r;end if;
 g2:=(r->>'concessao_id')::uuid;
 if public.mcp_reservar_tarefa_individual(l,b,t,p,'CI-655-A')->>'ok'='true' then raise exception 'Agente indevido';end if;
 r:=public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-655-A');
 if r->>'ok' is distinct from 'true' then raise exception 'Reserva autorizada recusada: %',r;end if;
 prazo:=(r->>'prazo_em')::timestamptz;
 if prazo is distinct from (select valido_ate from private.mcp_concessoes where id=g) then raise exception 'Lease excede concessão';end if;
 if public.mcp_reservar_tarefa_individual(l,b,tq,q,'CI-655-B')->>'erro' is distinct from 'Loja possui outra reserva MCP vigente; aguarde encerramento.' then raise exception 'Executor perdeu exclusividade';end if;
 r:=public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-655-A');
 if r->>'ok' is distinct from 'true' or (r->>'prazo_em')::timestamptz is distinct from prazo or (select count(*) from private.mcp_concessao_consumos where loja_id=l)<>1 then raise exception 'Retry consumiu cota ou renovou lease';end if;
 if private.mcp_concessao_cota(g,z) or not private.mcp_concessao_cota(g,p) then raise exception 'Cota não limita produtos distintos';end if;
 raise notice 'ok META concessão: consentimento, agente, exclusividade, prazo e cota idempotente';
 args:=jsonb_build_object('p_loja',l,'p_produto',p,'p_bling_id','65501','p_sku','CI-655-A','p_tipo','oem','p_valor','CI-META-OEM','p_fonte','Manual técnico sintético p. 9','p_confianca',0.8);
 if public.mcp_propor_reserva(l,a,t,2,'codigo_propor',args)->>'ok'='true' then raise exception 'Tentativa errada aceita';end if;
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',args||'{"p_tipo":"fabricante"}')->>'erro' is distinct from 'Campo não autorizado pela concessão.' then raise exception 'Escopo indevido';end if;
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',args||'{"p_fonte":"https://bit.ly/x"}')->>'erro' is distinct from 'fonte_invalida' then raise exception 'Fonte inválida aceita';end if;
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',args||'{"p_tipo":"similar","p_valor":"CI-META-CRUZADO"}')->>'erro' is distinct from 'sem_oem_comprovado' then raise exception 'C1 cruzado sem OEM aceito';end if;
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',args)->>'ok' is distinct from 'true' then raise exception 'OEM autorizado recusado';end if;
 if (select count(*) from public.produto_codigos where loja_id=l and produto_id=p and mcp_tarefa_id=t and mcp_tentativa=1 and mcp_agente=a and status='a_confirmar')<>1 then raise exception 'Atribuição incorreta';end if;
 raise notice 'ok META concessão: campo e tentativa recusados, fonte C0, OEM a confirmar atribuído';
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',args||'{"p_tipo":"similar","p_valor":"CI-META-CRUZADO"}')->>'ok' is distinct from 'true' then raise exception 'C1 cruzado com OEM da tentativa recusado';end if;
 if (select count(*) from public.produto_codigos where loja_id=l and produto_id=p and tipo='similar' and valor='CI-META-CRUZADO' and mcp_tarefa_id=t and mcp_tentativa=1 and mcp_agente=a and status='a_confirmar')<>1 then raise exception 'C1 atribuição incorreta';end if;
 raise notice 'ok META concessão C1: sem OEM recusado; OEM da tentativa permite apenas rascunho cruzado';
 r:=public.mcp_concessao_revogar(l,u,g);
 if r->>'ok' is distinct from 'true' then raise exception 'Revogação falhou';end if;
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',args||'{"p_valor":"CI-APOS-REVOGACAO"}')->>'ok'='true' then raise exception 'Proposta após revogação';end if;
 if public.mcp_concluir_reserva(l,a,t,1,'propostas')->>'ok'='true' then raise exception 'Conclusão após revogação';end if;
 if (select count(*) from public.produto_codigos where loja_id=l and produto_id=p)<>2 then raise exception 'Evidências alteradas';end if;
 -- Expiração simulada exclusivamente nas fixtures.
 update private.mcp_concessoes set autorizado_em=now()-interval '30 minutes',valido_ate=now()-interval '15 minutes' where id=g2;
 update public.enriquecimento_tarefas set mcp_autorizado_em=(select autorizado_em from private.mcp_concessoes where id=g2) where id=tq;
 if public.mcp_reservar_tarefa_individual(l,b,tq,q,'CI-655-B')->>'ok'='true' or (select tentativas from public.enriquecimento_tarefas where id=tq)<>0 then raise exception 'Expiração não bloqueou';end if;
 raise notice 'ok META concessão: revogação e expiração bloqueiam sem apagar evidências';
 if has_table_privilege('authenticated','private.mcp_concessoes','select') or has_function_privilege('anon','public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],int,int)','execute') then raise exception 'Privilégios excessivos nos novos objetos';end if;
 raise notice 'ok META concessão: acesso direto a novos objetos recusado';
end $teste$;
-- Verificar privilégios efetivos do gateway, não apenas chamadas como postgres.
-- A primeira reserva revogada é expirada apenas nesta fixture; nenhum histórico apagado.
update public.enriquecimento_tarefas set lease_ate=clock_timestamp()-interval '1 second'
where id='fa655000-0000-0000-0000-000000000008';
set local role service_role;
do $papel$
declare
 l uuid:='fa655000-0000-0000-0000-000000000001'; u uuid:='fa655000-0000-0000-0000-000000000002';
 z uuid:='fa655000-0000-0000-0000-000000000005';
 b text:='mcp:fa655000-0000-0000-0000-000000000007';
 t uuid; prev jsonb; r jsonb;
begin
 if current_user<>'service_role' then raise exception 'Papel efetivo incorreto';end if;
 if has_function_privilege('anon','private.mcp_concessao_campo(text,jsonb)','execute') or has_function_privilege('authenticated','private.mcp_concessao_campo(text,jsonb)','execute') then raise exception 'Classificador exposto';end if;
 prev:=public.mcp_concessao_previa(l,u,b,array[z])->'tarefas';
 if jsonb_array_length(prev) is distinct from 1 then raise exception 'Prévia service_role recusada';end if;
 t:=(prev->0->>'tarefa_id')::uuid;
 r:=public.mcp_concessao_confirmar(l,u,b,prev,array['codigo:oem'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão service_role recusada: %',r;end if;
 r:=public.mcp_reservar_tarefa_individual(l,b,t,z,'CI-655-C');
 if r->>'ok' is distinct from 'true' then raise exception 'Reserva service_role recusada: %',r;end if;
 r:=public.mcp_propor_reserva(l,b,t,1,'codigo_propor',jsonb_build_object('p_loja',l,'p_produto',z,'p_bling_id','65503','p_sku','CI-655-C','p_tipo','oem','p_valor','CI-SERVICE-OEM','p_fonte','Manual técnico sintético p. 10','p_confianca',0.8));
 if r->>'ok' is distinct from 'true' then raise exception 'Proposta service_role recusada: %',r;end if;
 raise notice 'ok META concessão: prévia, confirmação, reserva e proposta no papel service_role real';
end $papel$;
reset role;
rollback;
