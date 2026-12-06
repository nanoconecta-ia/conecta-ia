\set ON_ERROR_STOP on
-- Apenas PostgreSQL descartável. DDL e dados sintéticos revertidos em conjunto.
do $$begin if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;end$$;
begin;
do $$begin
 if to_regclass('private.mcp_concessoes') is null
 or to_regclass('private.mcp_concessao_alvos') is null
 or to_regclass('private.mcp_concessao_consumos') is null
 or to_regprocedure('public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],integer,integer)') is null
 or to_regprocedure('private.meta_aplicacao_evidencia(uuid,uuid,uuid,integer,text,jsonb)') is null
 then raise exception 'Migration de concessões não instalada'; end if;
end $$;
-- Injeção de falha exclusiva da fixture, removida pelo rollback da suíte.
create function pg_temp.meta_falha_recibo_ci() returns trigger language plpgsql as $falha$
begin
 if new.loja_id='fa655000-0000-0000-0000-000000000001'::uuid
 and new.ferramenta='conecta.aplicacao.evidencia' and new.entrada->>'versao'='Falha recibo CI' then
  raise exception 'Falha sintética do recibo' using errcode='PZ002';
 end if;
 return new;
end $falha$;
create trigger meta_falha_recibo_ci before insert on public.agente_chamadas_ferramenta
for each row execute function pg_temp.meta_falha_recibo_ci();
do $teste$
declare
 l uuid:='fa655000-0000-0000-0000-000000000001'; u uuid:='fa655000-0000-0000-0000-000000000002';
 p uuid:='fa655000-0000-0000-0000-000000000003'; q uuid:='fa655000-0000-0000-0000-000000000004'; z uuid:='fa655000-0000-0000-0000-000000000005';
 k uuid:='fa655000-0000-0000-0000-000000000006'; k2 uuid:='fa655000-0000-0000-0000-000000000007';
 t uuid:='fa655000-0000-0000-0000-000000000008'; tq uuid; tz uuid; g uuid; g2 uuid;
 a text:='mcp:'||k::text; b text:='mcp:'||k2::text;
 r jsonb; prev jsonb; args jsonb; aplic jsonb; prazo timestamptz; v_aplicacao uuid;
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
 r:=public.mcp_concessao_confirmar(l,u,a,prev,array['codigo:oem','codigo:cruzado','aplicacao:individual','campo:descricao_curta'],1,15);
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
 if r->>'contrato_aplicacao' is distinct from 'meta-c2-recibo-v1' then raise exception 'C2 contrato não anunciado';end if;
 if r->'campos_autorizados' is distinct from '["codigo:oem","codigo:cruzado","aplicacao:individual","campo:descricao_curta"]'::jsonb then raise exception 'Escopos da reserva divergentes';end if;
 prazo:=(r->>'prazo_em')::timestamptz;
 if prazo is distinct from (select valido_ate from private.mcp_concessoes where id=g) then raise exception 'Lease excede concessão';end if;
 if public.mcp_reservar_tarefa_individual(l,b,tq,q,'CI-655-B')->>'erro' is distinct from 'Loja possui outra reserva MCP vigente; aguarde encerramento.' then raise exception 'Executor perdeu exclusividade';end if;
 r:=public.mcp_reservar_tarefa_individual(l,a,t,p,'CI-655-A');
 if r->>'ok' is distinct from 'true' or (r->>'prazo_em')::timestamptz is distinct from prazo or (select count(*) from private.mcp_concessao_consumos where loja_id=l)<>1 then raise exception 'Retry consumiu cota ou renovou lease';end if;
 if private.mcp_concessao_cota(g,z) or not private.mcp_concessao_cota(g,p) then raise exception 'Cota não limita produtos distintos';end if;
 -- Contagem real do dia por loja/agente, não número de tarefas nem tentativas.
 if not exists(select 1 from jsonb_array_elements(public.mcp_concessao_listar(l,u)) j where j->>'id'=g::text and j->>'consumo_dia'='1' and j->>'dia_consumo'=(now() at time zone 'America/Sao_Paulo')::date::text and j->>'credencial_vigente'='true') then raise exception 'Consumo diário do agente A divergente';end if;
 if not exists(select 1 from jsonb_array_elements(public.mcp_concessao_listar(l,u)) j where j->>'id'=g2::text and j->>'consumo_dia'='0') then raise exception 'Consumo cruzado entre agentes';end if;
 if public.mcp_concessao_listar(l,k) is not null or public.mcp_concessao_listar(k,u) is not null then raise exception 'Histórico disponível a usuário ou loja divergente';end if;
 if has_function_privilege('anon','public.mcp_concessao_listar(uuid,uuid)','execute') or has_function_privilege('authenticated','public.mcp_concessao_listar(uuid,uuid)','execute') then raise exception 'Listagem privilegiada exposta';end if;
 raise notice 'ok META P2: consumo real por agente/dia, credencial vigente e isolamento';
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
 -- C2/C3: a evidência estruturada é validada sem persistência automática.
 insert into public.fontes(id,tipo,titulo,documento,mercado) values
 ('fa655000-0000-0000-0000-000000000021','epc','EPC sintético BR','Manual técnico sintético p. 9','BR'),
 ('fa655000-0000-0000-0000-000000000022','catalogo_comercial','B2B sintético BR','Catálogo comercial sintético p. 4','BR'),
 ('fa655000-0000-0000-0000-000000000023','epc','EPC sintético US','Manual US sintético p. 5','US');
 aplic:=jsonb_build_object('p_loja',l,'p_produto',p,'p_marca','Montadora CI','p_modelo','Modelo CI','p_versao','Versão CI','p_motorizacao','D4CB 16V EURO 5','p_codigo','CI-META-OEM','p_tipo_codigo','oem','p_tipo_ano','comercializacao_brasil','p_base','versao_do_veiculo','p_fonte_id','fa655000-0000-0000-0000-000000000021','p_fonte','Manual técnico sintético p. 9','p_fonte_data','2026-01-01','p_mercado','BR','p_regime','importado','p_ano_inicial',2014,'p_ano_final',2016,'p_confianca',0.9);
 r:=private.meta_aplicacao_evidencia(l,p,t,1,a,aplic);
 if r->>'estado' is distinct from 'evidencia_estruturada_a_confirmar' or r->>'confronto_fisico' is distinct from 'indeterminado' or (r->>'confianca_maxima')::numeric is distinct from 0.4 or r->>'persistencia_autorizada' is distinct from 'false' then raise exception 'C2 hipótese inesperada: %',r;end if;
 if r#>>'{finalidade_fonte,canal}' is distinct from 'epc_oem' or r#>>'{finalidade_fonte,categoria}' is distinct from 'tecnica_a_atestar'
 or r#>>'{finalidade_fonte,prova_aplicacao}' is distinct from 'false' or r#>>'{finalidade_fonte,conteudo_verificado}' is distinct from 'false'
 or r#>>'{finalidade_fonte,homologada}' is distinct from 'false' then raise exception 'P1 C2 classificação indevida: %',r;end if;
 update public.fontes set tipo='doc_fabricante_componente' where id='fa655000-0000-0000-0000-000000000021';
 r:=private.meta_aplicacao_evidencia(l,p,t,1,a,aplic);
 if r#>>'{finalidade_fonte,canal}' is distinct from 'fabricante' or r#>>'{finalidade_fonte,categoria}' is distinct from 'tecnica_a_atestar' then raise exception 'P1 C2 fabricante não classificado';end if;
 update public.fontes set tipo='homologacao' where id='fa655000-0000-0000-0000-000000000021';
 r:=private.meta_aplicacao_evidencia(l,p,t,1,a,aplic);
 if r#>>'{finalidade_fonte,estado}' is distinct from 'finalidade_tecnica_nao_classificada' or r#>>'{finalidade_fonte,prova_aplicacao}' is distinct from 'false' then raise exception 'P1 C2 homologação promovida indevidamente';end if;
 update public.fontes set tipo='epc' where id='fa655000-0000-0000-0000-000000000021';
 raise notice 'ok META P1/C2: classificação derivada de fonte, sem inferir aplicação ou homologação';
 if private.meta_aplicacao_evidencia(l,p,t,2,a,aplic)->>'erro' is distinct from 'identidade_ou_tentativa_invalida' then raise exception 'C2 tentativa errada';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,b,aplic)->>'erro' is distinct from 'identidade_ou_tentativa_invalida' then raise exception 'C2 agente errado';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic-'p_versao')->>'erro' is distinct from 'aplicacao_individual_incompleta' then raise exception 'C2 versão ausente aceita';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_base":"somente_motor"}')->>'erro' is distinct from 'mercado_ou_base_invalida' then raise exception 'C2 somente motor aceito';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_codigo":"OEM-ALHEIO"}')->>'erro' is distinct from 'sem_codigo_conferido' then raise exception 'C2 código alheio aceito';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_fonte_id":"fa655000-0000-0000-0000-000000000022","p_fonte":"Catálogo comercial sintético p. 4"}')->>'erro' is distinct from 'fonte_primaria_br_invalida' then raise exception 'C2 comercial como primária';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_fonte_id":"fa655000-0000-0000-0000-000000000023","p_fonte":"Manual US sintético p. 5"}')->>'erro' is distinct from 'fonte_primaria_br_invalida' then raise exception 'C2 exterior contaminou BR';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_modelo":"Modelo A / Modelo B"}')->>'erro' is distinct from 'aplicacao_nao_individual' then raise exception 'C2 aplicação agrupada aceita';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_ano_final":2013}')->>'erro' is distinct from 'anos_data_ou_confianca_invalidos' then raise exception 'C2 período inválido aceito';end if;
 raise notice 'ok META C2: estrutura individual BR, código, fonte primária, tentativa e período';
 insert into public.produto_enriquecimento(loja_id,produto_id,campo,valor,fonte,coletado_em,confianca,status) values
 (l,p,'espec:codigo_motor','"D4CB"'::jsonb,'Manual técnico sintético p. 9',now(),1,'aprovado'),
 (l,p,'espec:valvulas','16'::jsonb,'Manual técnico sintético p. 9',now(),1,'aprovado'),
 (l,p,'espec:norma_euro','5'::jsonb,'Manual técnico sintético p. 9',now(),1,'aprovado');
 r:=private.meta_aplicacao_evidencia(l,p,t,1,a,aplic);
 if r->>'confronto_fisico' is distinct from 'coerente_nos_atributos' or (r->>'confianca_maxima')::numeric is distinct from 0.7 or r->>'aprovacao_automatica' is distinct from 'false' then raise exception 'C3 coerência inesperada: %',r;end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_motorizacao":"D4CB 8V EURO 3"}')->>'erro' is distinct from 'divergencia_fisica' then raise exception 'C3 8V Euro3 aceito';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_motorizacao":"D4CB 16V 8V EURO 5"}')->>'erro' is distinct from 'confronto_fisico_incompleto_ou_ambiguo' then raise exception 'C3 ambiguidade aceita';end if;
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic||'{"p_motorizacao":"D4CB 16V"}')->>'erro' is distinct from 'confronto_fisico_incompleto_ou_ambiguo' then raise exception 'C3 Euro ausente aceito';end if;
 -- C4: OEM pendente não fundamenta descrição; apenas fato aprovado com fonte exata.
 if private.meta_descricao_fiel(l,p,'descricao_curta','Código OEM: CI-META-OEM.','Manual técnico sintético p. 9') then raise exception 'C4 OEM pendente aceito';end if;
 insert into public.produto_enriquecimento(loja_id,produto_id,campo,valor,fonte,coletado_em,confianca,status) values(l,p,'peso_kg','2.5'::jsonb,'Manual técnico sintético p. 9',now(),1,'aprovado');
 if not private.meta_descricao_fiel(l,p,'descricao_curta','Peso: 2.5 kg.','Manual técnico sintético p. 9') then raise exception 'C4 peso aprovado recusado';end if;
 if private.meta_descricao_fiel(l,p,'descricao_longa','Peso: 2.5 kg.','Manual técnico sintético p. 10') or private.meta_descricao_fiel(l,q,'descricao_curta','Peso: 2.5 kg.','Manual técnico sintético p. 9') or private.meta_descricao_fiel(l,p,'descricao_curta','Peça original e genuína.','Manual técnico sintético p. 9') or private.meta_descricao_fiel(l,p,'descricao_curta','Compatível com qualquer HR.','Manual técnico sintético p. 9') then raise exception 'C4 alegação não comprovada aceita';end if;
  -- Proposta e recibo devem nascer juntos; nenhuma marca é criada automaticamente.
 if public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic)->>'ok'='true' then raise exception 'C2 marca não aprovada aceita';end if;
 insert into public.marcas(loja_id,nome,tipo,status) values(l,'Montadora CI','veiculo','aprovado');
 r:=public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic);
 if r->>'ok' is distinct from 'true' or r->>'aplicacao_id' is null then raise exception 'C2 persistência candidata recusada: %',r;end if;
 if not exists(select 1 from public.produto_aplicacoes x where x.id=(r->>'aplicacao_id')::uuid and x.loja_id=l and x.produto_id=p and x.mcp_tarefa_id=t and x.mcp_tentativa=1 and x.mcp_agente=a and x.status='a_confirmar' and x.codigo_oem='CI-META-OEM' and x.confianca=0.7 and x.pagina_indexavel=false) then raise exception 'C2 aplicação sem identidade pendente';end if;
 if not exists(select 1 from public.agente_chamadas_ferramenta h where h.loja_id=l and h.tarefa_id=t and h.ferramenta='conecta.aplicacao.evidencia' and h.entrada->>'tentativa'='1' and h.entrada->>'produto_id'=p::text and h.entrada->>'versao'='Versão CI' and h.entrada->>'fonte_id'='fa655000-0000-0000-0000-000000000021' and h.saida->>'aplicacao_id'=(r->>'aplicacao_id') and h.saida->>'aprovacao_automatica'='false' and h.saida#>>'{finalidade_fonte,canal}'='epc_oem' and h.saida#>>'{finalidade_fonte,prova_aplicacao}'='false' and h.saida#>>'{finalidade_fonte,homologada}'='false') then raise exception 'C2 recibo ou classificação P1 ausente';end if;
 if has_table_privilege('anon','public.agente_chamadas_ferramenta','select') then raise exception 'C2 histórico exposto a anon';end if;
 raise notice 'ok META C2: proposta pendente e recibo estruturado no histórico existente';
 v_aplicacao:=(r->>'aplicacao_id')::uuid;
 r:=public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic);
 if r->>'ok' is distinct from 'true' or r->>'repetida' is distinct from 'true' or r->>'gravadas' is distinct from '0' or r->>'aplicacao_id' is distinct from v_aplicacao::text then raise exception 'C2 replay não idempotente: %',r;end if;
 if (select count(*) from public.produto_aplicacoes x where x.loja_id=l and x.produto_id=p)<>1 or (select count(*) from public.agente_chamadas_ferramenta h where h.loja_id=l and h.tarefa_id=t and h.ferramenta='conecta.aplicacao.evidencia')<>1 then raise exception 'C2 replay duplicou aplicação ou recibo';end if;
 if public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic||'{"p_versao":"Outra versão CI"}')->>'erro' is distinct from 'aplicacao_existente_revisao_de_evidencia' then raise exception 'C2 versão divergente duplicou projeção';end if;
 if public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic||'{"p_confianca":0.8}')->>'erro' is distinct from 'aplicacao_existente_revisao_de_evidencia' then raise exception 'C2 confiança divergente duplicou projeção';end if;
 raise notice 'ok META C2: replay idempotente e alteração de evidência recusada sem duplicar';
 begin
  perform public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic||'{"p_versao":"Falha recibo CI","p_ano_inicial":2015}');
  raise exception 'C2 falha do recibo não propagada';
 exception when sqlstate 'PZ002' then
  if sqlerrm is distinct from 'Falha sintética do recibo' then raise;end if;
 end;
 if (select count(*) from public.produto_aplicacoes x where x.loja_id=l and x.produto_id=p)<>1 or (select count(*) from public.agente_chamadas_ferramenta h where h.loja_id=l and h.tarefa_id=t and h.ferramenta='conecta.aplicacao.evidencia')<>1 then raise exception 'C2 falha do recibo deixou aplicação órfã';end if;
 raise notice 'ok META C2: falha injetada no recibo reverte a aplicação inteira';
 if public.mcp_propor_reserva(l,a,t,1,'enriquecimento_propor',jsonb_build_object('p_loja',l,'p_produto',p,'p_campo','descricao_curta','p_valor',to_jsonb('Compatível com qualquer HR.'::text)::text,'p_fonte','Manual técnico sintético p. 9','p_confianca',0.8))->>'erro' is distinct from 'descricao_sem_fato_aprovado' then raise exception 'C4 alegação persistida';end if;
 r:=public.mcp_propor_reserva(l,a,t,1,'enriquecimento_propor',jsonb_build_object('p_loja',l,'p_produto',p,'p_campo','descricao_curta','p_valor',to_jsonb('Peso: 2.5 kg.'::text)::text,'p_fonte','Manual técnico sintético p. 9','p_confianca',0.8));
 if r->>'ok' is distinct from 'true' or not exists(select 1 from public.produto_enriquecimento x where x.loja_id=l and x.produto_id=p and x.campo='descricao_curta' and x.valor=to_jsonb('Peso: 2.5 kg.'::text) and x.status='a_confirmar' and x.mcp_tarefa_id=t and x.mcp_tentativa=1) then raise exception 'C4 proposta não atribuída: %',r;end if;
 raise notice 'ok META C4: fato aprovado persistido somente como proposta atribuída';
 insert into public.produto_bula(produto_id,loja_id,medidas_peca,contraindicacoes,status,aprovada_em) values(p,l,'{"altura":1}',array['Alerta sintético para revisão'],'aprovada',now());
 if private.meta_descricao_fiel(l,p,'descricao_curta','Peso: 2.5 kg.','Manual técnico sintético p. 9') then raise exception 'C4 contraindicação ignorada';end if;
 raise notice 'ok META C4: somente fato aprovado e fonte exata, sem originalidade ou aplicação inferida';
 if private.meta_aplicacao_evidencia(l,p,t,1,a,aplic)->>'erro' is distinct from 'contraindicacao_revisao' then raise exception 'C3 contraindicação ignorada';end if;
 if public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic)->>'ok'='true' or (select count(*) from public.produto_aplicacoes where loja_id=l and produto_id=p)<>1 then raise exception 'C2 persistência após contraindicação';end if;
 raise notice 'ok META C3: 16V Euro5, divergência, ausência, ambiguidade, contraindicação e persistência bloqueada';
 r:=public.mcp_concessao_revogar(l,u,g);
 if r->>'ok' is distinct from 'true' then raise exception 'Revogação falhou';end if;
 if public.mcp_propor_reserva(l,a,t,1,'codigo_propor',args||'{"p_valor":"CI-APOS-REVOGACAO"}')->>'ok'='true' then raise exception 'Proposta após revogação';end if;
 if public.mcp_concluir_reserva(l,a,t,1,'propostas')->>'ok'='true' then raise exception 'Conclusão após revogação';end if;
 if public.mcp_propor_reserva(l,a,t,1,'aplicacao_propor_meta_c2',aplic)->>'ok'='true' then raise exception 'C2 replay após revogação aceito';end if;
 if (select count(*) from public.produto_aplicacoes x where x.loja_id=l and x.produto_id=p)<>1 or (select count(*) from public.agente_chamadas_ferramenta h where h.loja_id=l and h.tarefa_id=t and h.ferramenta='conecta.aplicacao.evidencia')<>1 then raise exception 'C2 revogação alterou evidência';end if;
 raise notice 'ok META C2: replay revogado recusado e evidência preservada';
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
 t uuid; prev jsonb; r jsonb; aplic jsonb;
begin
 if current_user<>'service_role' then raise exception 'Papel efetivo incorreto';end if;
 if has_function_privilege('anon','private.mcp_concessao_campo(text,jsonb)','execute') or has_function_privilege('authenticated','private.mcp_concessao_campo(text,jsonb)','execute') then raise exception 'Classificador exposto';end if;
 prev:=public.mcp_concessao_previa(l,u,b,array[z])->'tarefas';
 if jsonb_array_length(prev) is distinct from 1 then raise exception 'Prévia service_role recusada';end if;
 t:=(prev->0->>'tarefa_id')::uuid;
 r:=public.mcp_concessao_confirmar(l,u,b,prev,array['codigo:oem','aplicacao:individual'],1,15);
 if r->>'ok' is distinct from 'true' then raise exception 'Concessão service_role recusada: %',r;end if;
 r:=public.mcp_reservar_tarefa_individual(l,b,t,z,'CI-655-C');
 if r->>'ok' is distinct from 'true' then raise exception 'Reserva service_role recusada: %',r;end if;
 r:=public.mcp_propor_reserva(l,b,t,1,'codigo_propor',jsonb_build_object('p_loja',l,'p_produto',z,'p_bling_id','65503','p_sku','CI-655-C','p_tipo','oem','p_valor','CI-SERVICE-OEM','p_fonte','Manual técnico sintético p. 10','p_confianca',0.8));
 if r->>'ok' is distinct from 'true' then raise exception 'Proposta service_role recusada: %',r;end if;
 raise notice 'ok META concessão: prévia, confirmação, reserva e proposta no papel service_role real';
 aplic:=jsonb_build_object('p_marca','Montadora CI','p_modelo','Modelo CI','p_versao','Versão CI','p_motorizacao','D4CB 16V EURO 5','p_codigo','CI-SERVICE-OEM','p_tipo_codigo','oem','p_tipo_ano','comercializacao_brasil','p_base','versao_do_veiculo','p_fonte_id','fa655000-0000-0000-0000-000000000021','p_fonte','Manual técnico sintético p. 9','p_fonte_data','2026-01-01','p_mercado','BR','p_regime','importado','p_ano_inicial',2014,'p_ano_final',2016,'p_confianca',0.9)||jsonb_build_object('p_loja',l,'p_produto',z,'p_sku','CI-655-C','p_bling_id','65503');
 r:=private.meta_aplicacao_evidencia(l,z,t,1,b,aplic);
 if r->>'estado' is distinct from 'evidencia_estruturada_a_confirmar' or (r->>'confianca_maxima')::numeric is distinct from 0.4 then raise exception 'C2 service_role recusada: %',r;end if;
 if private.meta_descricao_fiel(l,z,'descricao_curta','Código OEM: CI-SERVICE-OEM.','Manual técnico sintético p. 10') then raise exception 'C4 service_role aceita pendência';end if;
 if has_function_privilege('anon','private.meta_aplicacao_evidencia(uuid,uuid,uuid,int,text,jsonb)','execute') or has_function_privilege('authenticated','private.meta_descricao_fiel(uuid,uuid,text,text,text)','execute') then raise exception 'Validador exposto';end if;
 raise notice 'ok META C2/C4: execução no papel service_role, sem autorização pública';
 r:=public.mcp_propor_reserva(l,b,t,1,'aplicacao_propor_meta_c2',aplic);
 if r->>'ok' is distinct from 'true' or r->>'aplicacao_id' is null then raise exception 'C2 service_role persistência recusada: %',r;end if;
 if not exists(select 1 from public.produto_aplicacoes x where x.id=(r->>'aplicacao_id')::uuid and x.loja_id=l and x.produto_id=z and x.status='a_confirmar' and x.confianca=0.4 and x.mcp_tarefa_id=t and x.mcp_tentativa=1 and x.mcp_agente=b) then raise exception 'C2 service_role sem atribuição';end if;
 if not exists(select 1 from public.agente_chamadas_ferramenta h where h.loja_id=l and h.tarefa_id=t and h.ferramenta='conecta.aplicacao.evidencia' and h.saida->>'aplicacao_id'=(r->>'aplicacao_id')) then raise exception 'C2 service_role recibo ausente';end if;
 raise notice 'ok META C2: aplicação pendente e recibo atômico no papel service_role';
end $papel$;
reset role;
-- RLS real sobre os dois recibos já gerados pela RPC canônica.
insert into public.lojas(id,nome,slug) values('fa655000-0000-0000-0000-000000000031','CI outra loja','ci-meta-655-outra');
insert into public.usuarios_loja(loja_id,user_id,papel) values('fa655000-0000-0000-0000-000000000031','fa655000-0000-0000-0000-000000000032','lojista');
set local role authenticated;
select set_config('request.jwt.claim.sub','fa655000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"fa655000-0000-0000-0000-000000000002","role":"authenticated"}',true);
do $rls$begin
 if (select count(*) from public.agente_chamadas_ferramenta h where h.loja_id='fa655000-0000-0000-0000-000000000001' and h.ferramenta='conecta.aplicacao.evidencia')<>2 then raise exception 'Lojista não consegue ler recibos reais';end if;
end $rls$;
select set_config('request.jwt.claim.sub','fa655000-0000-0000-0000-000000000032',true);
select set_config('request.jwt.claims','{"sub":"fa655000-0000-0000-0000-000000000032","role":"authenticated"}',true);
do $rls$begin
 if exists(select 1 from public.agente_chamadas_ferramenta h where h.loja_id='fa655000-0000-0000-0000-000000000001' and h.ferramenta='conecta.aplicacao.evidencia') then raise exception 'Recibo vazou entre lojas';end if;
end $rls$;
reset role;
do $rls$begin
 if has_table_privilege('anon','public.agente_chamadas_ferramenta','SELECT') or has_column_privilege('anon','public.agente_chamadas_ferramenta','entrada','SELECT') or has_column_privilege('anon','public.agente_chamadas_ferramenta','saida','SELECT') then raise exception 'Recibo exposto anon';end if;
 raise notice 'ok META C2: recibos reais visíveis ao lojista, outra loja e anon recusados';
end $rls$;
rollback;
