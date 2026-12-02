-- CI descartável, aprovado para execução no PR #555; nunca em produção.
-- Não adicionar ao runner antes de revisão do SQL. A transação final desfaz fixtures/DDL.
\set ON_ERROR_STOP on
do $$begin if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;end$$;
begin;
\ir ../../docs/conector-ia/porteiro-concessoes/MIGRACAO_PROPOSTA.sql
\ir ../../docs/conector-ia/porteiro-concessoes/MIGRACAO_PROPOSTA.sql
create or replace function public.afirma(ok boolean,msg text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FALHOU: %',msg;end if;raise notice 'ok: %',msg;end$$;
insert into public.lojas(id,nome,slug) values ('fa600000-0000-0000-0000-000000000001','CI loja A','ci-concessao-a'),('fa600000-0000-0000-0000-000000000002','CI loja B','ci-concessao-b');
insert into public.usuarios_loja(loja_id,user_id,papel) values ('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003','lojista');
insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em) values ('fa600000-0000-0000-0000-000000000004','fa600000-0000-0000-0000-000000000001','CI agente A',repeat('a',64),array['propor'],'fa600000-0000-0000-0000-000000000003',now()+interval '1 hour'),('fa600000-0000-0000-0000-000000000005','fa600000-0000-0000-0000-000000000001','CI agente B',repeat('b',64),array['propor'],'fa600000-0000-0000-0000-000000000003',now()+interval '1 hour');
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values
('fa600000-0000-0000-0000-000000000006','fa600000-0000-0000-0000-000000000001','60001','CI-ATIVO','Ativo','A'),
('fa600000-0000-0000-0000-000000000007','fa600000-0000-0000-0000-000000000001','60002','CI-E','Excluido','E'),
('fa600000-0000-0000-0000-000000000008','fa600000-0000-0000-0000-000000000001','60003','CI-AUS','Ausente','ausente'),
('fa600000-0000-0000-0000-000000000009','fa600000-0000-0000-0000-000000000001','60004','CI-PAUSA','Pausado','A'),
('fa600000-0000-0000-0000-000000000010','fa600000-0000-0000-0000-000000000001','60005','CI-DUP','Duplicado','A'),
('fa600000-0000-0000-0000-000000000011','fa600000-0000-0000-0000-000000000001','60006','ci-dup','Duplicado ativo','A'),
('fa600000-0000-0000-0000-000000000012','fa600000-0000-0000-0000-000000000002','60007','CI-OUTRO','Outra loja','A');
insert into public.produto_automacao(loja_id,produto_id,pausado) values ('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000009',true);
insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,mcp_agente_autorizado,mcp_autorizado_por,mcp_autorizado_em) values ('fa600000-0000-0000-0000-000000000013','fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000006','mcp:cadastro','mcp:fa600000-0000-0000-0000-000000000004','fa600000-0000-0000-0000-000000000003',now());
select public.afirma(not has_table_privilege('authenticated','private.mcp_concessoes','select') and not has_function_privilege('anon','public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],int,int)','execute'),'cliente não possui acesso direto');
select public.afirma(public.mcp_reservar_tarefa_individual('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000004','fa600000-0000-0000-0000-000000000013','fa600000-0000-0000-0000-000000000006','CI-ATIVO')->>'ok' is distinct from 'true','vínculo legado sem concessão recusado');
select set_config('teste.prev',public.mcp_concessao_previa('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003','mcp:fa600000-0000-0000-0000-000000000004',array['fa600000-0000-0000-0000-000000000006','fa600000-0000-0000-0000-000000000007','fa600000-0000-0000-0000-000000000008','fa600000-0000-0000-0000-000000000009','fa600000-0000-0000-0000-000000000010']::uuid[])::text,true);
select public.afirma(jsonb_array_length(current_setting('teste.prev')::jsonb->'tarefas')=1 and jsonb_array_length(current_setting('teste.prev')::jsonb->'ignoradas')=4,'excluído ausente pausado duplicado não entram');
select public.afirma((select count(*) from private.mcp_concessoes)=0,'prévia não grava');
update public.produtos set situacao='E' where id='fa600000-0000-0000-0000-000000000011';
select public.afirma(jsonb_array_length(public.mcp_concessao_previa('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003','mcp:fa600000-0000-0000-0000-000000000004',array['fa600000-0000-0000-0000-000000000010']::uuid[])->'tarefas')=1,'histórico excluído não conflita com único ativo');
select public.afirma(private.mcp_gtin_valido('7891000053508') and not private.mcp_gtin_valido('7891000053509'),'GTIN valida dígito verificador');
select set_config('teste.concessao',public.mcp_concessao_confirmar('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003','mcp:fa600000-0000-0000-0000-000000000004',current_setting('teste.prev')::jsonb->'tarefas',array['codigo:oem'],1,15)::text,true);
select public.afirma(current_setting('teste.concessao')::jsonb->>'ok'='true','concessão explícita');
select public.afirma(public.mcp_reservar_tarefa_individual('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000005','fa600000-0000-0000-0000-000000000013','fa600000-0000-0000-0000-000000000006','CI-ATIVO')->>'ok' is distinct from 'true','segundo agente não reivindica tarefa alheia');
select public.afirma(public.mcp_reservar_tarefa_individual('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000004','fa600000-0000-0000-0000-000000000013','fa600000-0000-0000-0000-000000000006','CI-ATIVO')->>'ok'='true','ativo com concessão vigente reivindica');
select public.afirma(public.mcp_propor_reserva('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000004','fa600000-0000-0000-0000-000000000013',1,'codigo_propor',jsonb_build_object('p_loja','fa600000-0000-0000-0000-000000000001','p_produto','fa600000-0000-0000-0000-000000000006','p_tipo','oem','p_valor','CI-OEM','p_fonte','documento sintético','p_confianca',0.8))->>'ok'='true','proposta OEM candidata');
select public.afirma((select count(*) from public.produto_codigos where produto_id='fa600000-0000-0000-0000-000000000006' and status='a_confirmar' and mcp_tentativa=1)=1,'proposta pendente atribuída');
select public.afirma(public.mcp_propor_reserva('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000004','fa600000-0000-0000-0000-000000000013',1,'enriquecimento_propor',jsonb_build_object('p_loja','fa600000-0000-0000-0000-000000000001','p_produto','fa600000-0000-0000-0000-000000000006','p_campo','preco','p_valor','1','p_fonte','fixture','p_confianca',0.8))->>'ok' is distinct from 'true','campo comercial recusado');
select public.afirma(public.mcp_concluir_reserva('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000005','fa600000-0000-0000-0000-000000000013',1,'propostas')->>'ok' is distinct from 'true','outro agente não conclui');
select public.afirma(public.mcp_concessao_revogar('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003',(current_setting('teste.concessao')::jsonb->>'concessao_id')::uuid)->>'ok'='true','revogação explícita');
select public.afirma(public.mcp_concluir_reserva('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000004','fa600000-0000-0000-0000-000000000013',1,'propostas')->>'ok' is distinct from 'true','revogado não conclui');
-- Distinção entre expiração natural e revogação explícita.
select public.afirma((select revogado_em is not null from private.mcp_concessoes where id=(current_setting('teste.concessao')::jsonb->>'concessao_id')::uuid),'revogação humana registrada');
select set_config('teste.prev2',public.mcp_concessao_previa('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003','mcp:fa600000-0000-0000-0000-000000000005',array['fa600000-0000-0000-0000-000000000010']::uuid[])::text,true);
select set_config('teste.concessao2',public.mcp_concessao_confirmar('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003','mcp:fa600000-0000-0000-0000-000000000005',current_setting('teste.prev2')::jsonb->'tarefas',array['codigo:oem'],1,15)::text,true);
select public.afirma(current_setting('teste.concessao2')::jsonb->>'ok'='true','segundo agente possui concessão independente');
update private.mcp_concessoes set autorizado_em=now()-interval '30 minutes',valido_ate=now()-interval '15 minutes' where id=(current_setting('teste.concessao2')::jsonb->>'concessao_id')::uuid;
select public.afirma(public.mcp_reservar_tarefa_individual('fa600000-0000-0000-0000-000000000001','mcp:fa600000-0000-0000-0000-000000000005',(current_setting('teste.prev2')::jsonb->'tarefas'->0->>'tarefa_id')::uuid,'fa600000-0000-0000-0000-000000000010','CI-DUP')->>'ok' is distinct from 'true','concessão expirada não reserva');
select public.afirma((select revogado_em is null from private.mcp_concessoes where id=(current_setting('teste.concessao2')::jsonb->>'concessao_id')::uuid),'expiração mantém revogado_em nulo');
select public.afirma(jsonb_array_length(public.mcp_concessao_previa('fa600000-0000-0000-0000-000000000001','fa600000-0000-0000-0000-000000000003','mcp:fa600000-0000-0000-0000-000000000005',array['fa600000-0000-0000-0000-000000000012']::uuid[])->'tarefas')=0,'produto de outra loja recusado');
rollback;
-- Pendentes antes de habilitar: concorrência real, expiração, revalidação após
-- duplicidade posterior, quota diária, outra loja, reversão/reinstalação,
-- fixture das duas identidades OAuth e ausência de fonte. T3 cobre prova primária.
