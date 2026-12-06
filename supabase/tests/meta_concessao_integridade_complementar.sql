\set ON_ERROR_STOP on
-- Contrato complementar para a migration efetiva do Claude. NÃO carrega minutas.
-- CI descartável somente. A ausência da migration deve reprovar, não ser ignorada.
do $$
begin
 if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;
 if to_regclass('private.mcp_concessoes') is null
 or to_regclass('private.mcp_concessao_alvos') is null
 or to_regclass('private.mcp_concessao_consumos') is null
 or to_regprocedure('private.mcp_gtin_valido(text)') is null
 or to_regprocedure('public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],integer,integer)') is null
 then raise exception 'Migration efetiva de concessão ausente';end if;
end $$;
begin;
do $teste$
declare
 l uuid:='fa660000-0000-0000-0000-000000000001'; l2 uuid:='fa660000-0000-0000-0000-000000000002';
 u uuid:='fa660000-0000-0000-0000-000000000003'; u2 uuid:='fa660000-0000-0000-0000-000000000004';
 p uuid:='fa660000-0000-0000-0000-000000000005'; q uuid:='fa660000-0000-0000-0000-000000000006';
 z uuid:='fa660000-0000-0000-0000-000000000007'; k uuid:='fa660000-0000-0000-0000-000000000008';
 k2 uuid:='fa660000-0000-0000-0000-000000000009'; a text:='mcp:'||k::text; b text:='mcp:'||k2::text;
 r jsonb; prev jsonb; t uuid; t2 uuid; g uuid; g2 uuid; x text; bloqueado boolean;
begin
 -- GTIN de fixture, sem afirmar cadastro GS1. Comprimentos 8,12,13,14.
 foreach x in array array['96385074','036000291452','8592779015900','08592779015900'] loop
  if private.mcp_gtin_valido(x) is distinct from true then raise exception 'GTIN válido recusado: %',x;end if;
 end loop;
 foreach x in array array['00000000','000000000000','0000000000000','00000000000000','8592779015901','123','85927790159A0','85927790-15900'] loop
  if private.mcp_gtin_valido(x) is distinct from false then raise exception 'GTIN inválido aceito: %',x;end if;
 end loop;
 raise notice 'ok META complementar: formatos GTIN e recusa de zeros/dígito inválido';
 insert into public.lojas(id,nome,slug) values(l,'CI META 660 A','ci-meta-660-a'),(l2,'CI META 660 B','ci-meta-660-b');
 insert into public.usuarios_loja(loja_id,user_id,papel) values(l,u,'lojista'),(l2,u2,'lojista');
 insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em) values
 (k,l,'CI GPT',repeat('a',64),array['propor'],u,clock_timestamp()+interval '1 hour'),
 (k2,l2,'CI Claude',repeat('b',64),array['propor'],u2,clock_timestamp()+interval '1 hour');
 insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,gtin) values
 (p,l,'66001','CI-660-A','Fixture A','A','8592779015900'),
 (z,l2,'66001','CI-660-A','Fixture B outra loja','A','8592779015900');
 prev:=public.mcp_concessao_previa(l,u,a,array[p])->'tarefas';
 if jsonb_array_length(prev) is distinct from 1 then raise exception 'Identidade em loja distinta bloqueou indevidamente a loja A';end if;
 t:=(prev->0->>'tarefa_id')::uuid;
 r:=public.mcp_concessao_confirmar(l,u,a,prev,array['codigo:oem'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão A recusada: %',r;end if;
 g:=(r->>'concessao_id')::uuid;
 prev:=public.mcp_concessao_previa(l2,u2,b,array[z])->'tarefas';
 if jsonb_array_length(prev) is distinct from 1 then raise exception 'Prévia legítima B recusada';end if;
 t2:=(prev->0->>'tarefa_id')::uuid;
 r:=public.mcp_concessao_confirmar(l2,u2,b,prev,array['codigo:oem'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão B recusada: %',r;end if;
 g2:=(r->>'concessao_id')::uuid;
 if jsonb_array_length(public.mcp_concessao_previa(l,u,a,array[z])->'tarefas') is distinct from 0 then raise exception 'Prévia aceita produto de outra loja';end if;
 if public.mcp_reservar_tarefa_individual(l,a,t2,z,'CI-660-A')->>'ok'='true'
 or public.mcp_reservar_tarefa_individual(l2,a,t2,z,'CI-660-A')->>'ok'='true'
 or public.mcp_reservar_tarefa_individual(l,b,t,p,'CI-660-A')->>'ok'='true' then raise exception 'Reserva cruzada entre lojas/credenciais aceita';end if;
 if (select tentativas from public.enriquecimento_tarefas where id=t)<>0 or (select tentativas from public.enriquecimento_tarefas where id=t2)<>0 then raise exception 'Reserva inválida consumiu tentativa';end if;
 raise notice 'ok META complementar: isolamento por loja, credencial e alvo sem consumir tentativa';
 -- Inserção direta como administrador da fixture: verificar integridade relacional
 -- mesmo fora do caminho normal das RPCs. A transação do teste é revertida.
 bloqueado:=false;
 begin
  insert into private.mcp_concessao_alvos(concessao_id,tarefa_id,produto_id,sku,bling_id,tipo)
  select g,t2,z,'CI-660-A','66001',tipo from public.enriquecimento_tarefas where id=t2;
 exception when foreign_key_violation or check_violation or insufficient_privilege or raise_exception then bloqueado:=true;
 end;
 if not bloqueado then raise exception 'Concessão A aceitou alvo da loja B diretamente';end if;
 bloqueado:=false;
 begin
  insert into private.mcp_concessao_consumos(loja_id,agente,dia,produto_id,concessao_id)
  values(l,a,(clock_timestamp() at time zone 'America/Sao_Paulo')::date,z,g);
 exception when foreign_key_violation or check_violation or insufficient_privilege or raise_exception then bloqueado:=true;
 end;
 if not bloqueado then raise exception 'Consumo A aceitou produto da loja B diretamente';end if;
 bloqueado:=false;
 begin
  insert into private.mcp_concessao_consumos(loja_id,agente,dia,produto_id,concessao_id)
  values(l,b,(clock_timestamp() at time zone 'America/Sao_Paulo')::date,p,g);
 exception when foreign_key_violation or check_violation or insufficient_privilege or raise_exception then bloqueado:=true;
 end;
 if not bloqueado then raise exception 'Consumo aceitou agente divergente';end if;
 raise notice 'ok META complementar: integridade direta de alvo, agente e consumo multiloja';
 -- GTIN-13 e GTIN-14 com zero de preenchimento identificam o mesmo item.
 -- Aceita rejeição da duplicata já no banco, ou bloqueio explícito pelo Porteiro.
 bloqueado:=false;
 begin
  insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,gtin)
  values(q,l,'66002','CI-660-B','Fixture duplicata GTIN','A','08592779015900');
 exception when unique_violation or check_violation then bloqueado:=true;
 end;
 if not bloqueado then
  if jsonb_array_length(public.mcp_concessao_previa(l,u,a,array[q])->'tarefas') is distinct from 0
  or public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-660-A')->>'ok'='true' then raise exception 'GTIN canônico duplicado aceito';end if;
  -- Remover somente fixture nunca autorizada, sem histórico, para testar reserva legítima.
  delete from public.produtos where id=q and loja_id=l;
 end if;
 raise notice 'ok META complementar: GTIN canônico duplicado bloqueado';
 r:=public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-660-A');
 if r->>'ok' is distinct from 'true' then raise exception 'Reserva legítima A recusada: %',r;end if;
 r:=public.mcp_reservar_tarefa_individual(l2,b,t2,z,'CI-660-A');
 if r->>'ok' is distinct from 'true' then raise exception 'Reserva independente B recusada: %',r;end if;
 if (select count(*) from private.mcp_concessao_consumos where loja_id in(l,l2))<>2 then raise exception 'Consumo interloja incorreto';end if;
 raise notice 'ok META complementar: lojas distintas operam sem bloquear uma à outra';
 -- Exclusão de concessão com histórico: não aceitar destruição
 -- silenciosa dos registros de autorização e consumo. Guardas devem ser
 -- provadas separadamente do mecanismo de revogação.
 r:=public.mcp_concessao_revogar(l,u,g);
 if r->>'ok' is distinct from 'true' then raise exception 'Revogação legítima recusada';end if;
 if not exists(select 1 from private.mcp_concessoes where id=g and revogado_em is not null)
 or not exists(select 1 from private.mcp_concessao_alvos where concessao_id=g and tarefa_id=t and produto_id=p)
 or not exists(select 1 from private.mcp_concessao_consumos where concessao_id=g and produto_id=p) then raise exception 'Revogação apagou histórico';end if;
 bloqueado:=false;
 begin
  delete from private.mcp_concessoes where id=g;
 exception when foreign_key_violation or check_violation or insufficient_privilege or raise_exception then bloqueado:=true;
 end;
 if not bloqueado and not exists(select 1 from private.mcp_concessoes where id=g) then raise exception 'Exclusão destrutiva de concessão histórica permitida; avaliar FK/CASCADE e política de retenção';end if;
 bloqueado:=false;
 begin
  delete from public.enriquecimento_tarefas where id=t;
 exception when foreign_key_violation or check_violation or insufficient_privilege or raise_exception then bloqueado:=true;
 end;
 if not bloqueado then raise exception 'Exclusão de tarefa com concessão histórica permitida';end if;
 bloqueado:=false;
 begin
  delete from public.produtos where id=p;
 exception when foreign_key_violation or check_violation or insufficient_privilege or raise_exception then bloqueado:=true;
 end;
 if not bloqueado then raise exception 'Exclusão de produto com concessão histórica permitida';end if;
 if not exists(select 1 from private.mcp_concessao_alvos where concessao_id=g and tarefa_id=t and produto_id=p)
 or not exists(select 1 from private.mcp_concessao_consumos where concessao_id=g and produto_id=p) then raise exception 'Histórico perdido após tentativas de exclusão';end if;
 if has_column_privilege('service_role','private.mcp_concessoes','loja_id','UPDATE')
 or has_column_privilege('service_role','private.mcp_concessoes','agente','UPDATE')
 or has_column_privilege('service_role','private.mcp_concessoes','campos','UPDATE')
 or not has_column_privilege('service_role','private.mcp_concessoes','revogado_em','UPDATE') then raise exception 'ACL de mutação da concessão não está restrita à revogação';end if;
 raise notice 'ok META complementar: revogação preserva histórico; exclusão de concessão, tarefa ou produto recusada; mutação restrita';
end $teste$;
rollback;
