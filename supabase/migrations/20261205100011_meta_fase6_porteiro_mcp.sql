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
