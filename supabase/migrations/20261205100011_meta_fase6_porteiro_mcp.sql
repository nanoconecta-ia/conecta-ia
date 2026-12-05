-- META Fase 6 — reconciliação com a infraestrutura operacional existente.
-- Candidata ainda em Draft. Não executar em banco hospedado.
-- Não criar nano_fila, mcp_escopos, porteiro_regras ou porteiro_resultados:
-- a fila enriquecimento_tarefas, a reserva individual, o Policy Engine e
-- o registro único de ferramentas são as autoridades já implementadas.
-- Não executar SQL proveniente de regras configuráveis ou cadastrar escopos comerciais.
-- Se a versão experimental já tiver sido aplicada em outro ambiente, exigir
-- inventário de dependências e migração de retirada separada; não apagar dados.
do $meta_fase6_reuso$
begin
 if to_regclass('public.enriquecimento_tarefas') is null
 or to_regclass('public.loja_mcp_chaves') is null
 or to_regclass('public.pair_sessoes') is null
 or to_regclass('public.produto_automacao') is null
 or to_regclass('public.produto_travas') is null
 or to_regprocedure('public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,integer,boolean)') is null
 then raise exception 'Infraestrutura canônica do Porteiro ausente; interromper migration'; end if;
 if to_regclass('public.nano_fila') is not null
 or to_regclass('public.mcp_escopos') is not null
 or to_regclass('public.porteiro_regras') is not null
 or to_regclass('public.porteiro_resultados') is not null
 then raise exception 'Estruturas experimentais preexistentes; revisão humana obrigatória'; end if;
end $meta_fase6_reuso$;

-- O gateway existente lê estas três especificações físicas explicitamente.
-- Alinhar a lista fechada de campos do banco, sem abrir prefixos genéricos,
-- preço, estoque, custo, fornecedor, fiscal, aprovação ou publicação.
alter table public.produto_enriquecimento
 drop constraint produto_enriquecimento_campo_valido,
 add constraint produto_enriquecimento_campo_valido check (campo in (
 'marca_peca','descricao_curta','descricao_longa','peso_kg','dimensoes',
 'categoria_sugerida','ncm_sugerido','espec:codigo_motor','espec:valvulas','espec:norma_euro'
 ));

-- DOWN: a reversão desta lista fechada exige que não haja linhas nos três
-- campos adicionais. Não excluir ou renomear evidências para forçar rollback.
-- Nenhuma fila ou autoridade nova foi criada.

-- META: fortalecer apenas o portão de proposta MCP existente, preservando sua
-- assinatura, security invoker e privilégios. Sem alteração de RPCs avulsas
-- dos demais fluxos autenticados. A reversão requer revisão do contrato anterior.
create or replace function public.mcp_propor_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_operacao text,p_args jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int;
begin
 produto:=(p_args->>'p_produto')::uuid;
 if produto is null or p_dono is null or p_args->>'p_loja' is distinct from p_loja::text then
  return jsonb_build_object('erro','Identidade da proposta inválida.');
 end if;
 -- O fluxo MCP não aceita mais propostas avulsas; a identidade vem da
 -- reserva individual e do snapshot físico, nunca de uma busca por SKU.
 if p_tarefa is null or p_tentativa is null or p_tentativa not between 1 and 3 then
  return jsonb_build_object('erro','Informe tarefa_id e tentativa da reserva autorizada.');
 end if;
 select sku into sku_atual from public.produtos where loja_id=p_loja and id=produto;
 reserva:=public.mcp_reservar_tarefa_individual(p_loja,p_dono,p_tarefa,produto,sku_atual,p_tentativa,false);
 if reserva->>'ok' is distinct from 'true' then return reserva; end if;
 -- A RPC acima detém os locks da loja/produto/pausa/credencial e da tarefa
 -- até o commit. Confirmar snapshot completo mesmo para reservas legadas.
 if not exists(
  select 1 from public.enriquecimento_tarefas t
  join public.produtos p on p.id=t.produto_id and p.loja_id=t.loja_id
  where t.loja_id=p_loja and t.id=p_tarefa and t.produto_id=produto
   and t.status='reivindicada' and t.lease_por=p_dono and t.tentativas=p_tentativa
   and t.lease_ate>clock_timestamp() and p.situacao='A'
   and nullif(btrim(t.mcp_bling_id_reservado),'') is not null
   and t.mcp_sku_reservado=p.sku and t.mcp_bling_id_reservado=p.bling_id::text
   and (not(p_args ? 'p_bling_id') or p_args->>'p_bling_id'=p.bling_id::text)
   and (not(p_args ? 'p_sku') or p_args->>'p_sku'=p.sku)
 ) then return jsonb_build_object('erro','Identidade física reservada divergente ou incompleta.'); end if;
 perform set_config('conecta.mcp_proposta',jsonb_build_object('loja',p_loja,'produto',produto,'tarefa',p_tarefa,'tentativa',p_tentativa,'agente',p_dono)::text,true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 case p_operacao
 when 'enriquecimento_propor' then
  perform public.enriquecimento_propor(p_loja,produto,p_args->>'p_campo',(p_args->>'p_valor')::jsonb,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'codigo_propor' then
  perform public.codigo_propor(p_loja,produto,p_args->>'p_tipo',p_args->>'p_valor',p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'aplicacao_propor' then
  perform public.aplicacao_propor(p_loja,produto,p_args->>'p_modelo',p_args->>'p_motorizacao',(p_args->>'p_ano_inicial')::int,(p_args->>'p_ano_final')::int,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 else raise exception 'Operação não autorizada' using errcode='42501';
 end case;
 n:=current_setting('conecta.mcp_gravacoes')::int;
 perform set_config('conecta.mcp_proposta','',true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 if p_tarefa is not null and n=0 then return jsonb_build_object('erro','Nenhuma proposta nova persistida.'); end if;
 return jsonb_build_object('ok',true,'gravadas',n);
end $$;
