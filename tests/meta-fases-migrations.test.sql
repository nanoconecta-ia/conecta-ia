-- =============================================================================
-- Testes de regressão para migrações META Fases 1–6
-- Fase 4 removida na reconciliação GPT/Claude (tabelas já existiam)
-- Executar em ambiente local/preview (NÃO em produção)
-- =============================================================================

-- ===== FASE 1 =====

-- 1) Extensões: colunas adicionadas
do $$
begin
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'fabricantes_peca'
    and column_name = 'alias_normalizado') = 1,
    'fabricantes_peca.alias_normalizado não existe';
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'fontes'
    and column_name = 'hash_conteudo') = 1,
    'fontes.hash_conteudo não existe';
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'taxonomia_nos'
    and column_name = 'campos_obrigatorios') = 1,
    'taxonomia_nos.campos_obrigatorios não existe';
  raise notice 'FASE 1 OK: extensões a tabelas existentes';
end $$;

-- 2) 7 tabelas novas da Fase 1
do $$
declare
  t text;
  tabelas text[] := array['evidencias', 'produto_industrial', 'produto_loja_industrial',
    'publicacoes', 'pranchas_epc', 'nos_pnc', 'perfis_visuais'];
begin
  foreach t in array tabelas loop
    assert (select count(*) from information_schema.tables
      where table_schema = 'public' and table_name = t) = 1,
      format('tabela %s não existe', t);
  end loop;
  raise notice 'FASE 1 OK: 7 tabelas novas existem';
end $$;

-- 3) RLS em tabelas Fase 1
do $$
declare
  t text;
  tabelas text[] := array['evidencias', 'produto_industrial', 'produto_loja_industrial',
    'publicacoes', 'pranchas_epc', 'nos_pnc', 'perfis_visuais'];
begin
  foreach t in array tabelas loop
    assert (select rowsecurity from pg_tables
      where schemaname = 'public' and tablename = t) = true,
      format('RLS não habilitado em %s', t);
  end loop;
  raise notice 'FASE 1 OK: RLS habilitado';
end $$;

-- 4) Enum estado_publicacao
do $$
begin
  assert (select count(*) from pg_type where typname = 'estado_publicacao') = 1,
    'enum estado_publicacao não existe';
  raise notice 'FASE 1 OK: enum estado_publicacao';
end $$;

-- ===== FASE 2 =====

-- 5) Colunas de espelho/enriquecimento em produtos
do $$
declare
  col text;
  colunas text[] := array['ncm', 'cest', 'origem_fiscal', 'sync_hash',
    'duplicado', 'enriquecido_em', 'enriquecimento_versao'];
begin
  foreach col in array colunas loop
    assert (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'produtos'
      and column_name = col) = 1,
      format('produtos.%s não existe', col);
  end loop;
  raise notice 'FASE 2 OK: colunas de espelho em produtos';
end $$;

-- 6) View divergencias_espelho
do $$
begin
  assert (select count(*) from information_schema.views
    where table_schema = 'public' and table_name = 'divergencias_espelho') = 1,
    'view divergencias_espelho não existe';
  raise notice 'FASE 2 OK: view divergencias_espelho';
end $$;

-- 7) Função sync_pode_sobrescrever
do $$
begin
  assert (select count(*) from information_schema.routines
    where routine_schema = 'public' and routine_name = 'sync_pode_sobrescrever') = 1,
    'função sync_pode_sobrescrever não existe';
  raise notice 'FASE 2 OK: função sync_pode_sobrescrever';
end $$;

-- ===== FASE 3 =====

-- 8) Tabela categoria_atributos
do $$
begin
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'categoria_atributos') = 1,
    'tabela categoria_atributos não existe';
  assert (select rowsecurity from pg_tables
    where schemaname = 'public' and tablename = 'categoria_atributos') = true,
    'RLS não habilitado em categoria_atributos';
  raise notice 'FASE 3 OK: categoria_atributos com RLS';
end $$;

-- ===== FASE 4 — REMOVIDA =====
-- Fase 4 (Nano EPC intercâmbio) removida na reconciliação com GPT.
-- As tabelas de genealogia veicular (montadoras, modelos, versoes, pecas_ref,
-- pecas_aplicacoes_tecnicas, ref_cruzada) já existem em 20261015000001.
-- As tabelas de identidade industrial (produto_industrial, produto_loja_industrial)
-- foram criadas pelo GPT na Fase 1 (20261205100003).

-- ===== FASE 5 =====

-- 11) Extensões em pranchas_epc e nos_pnc
do $$
begin
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'pranchas_epc'
    and column_name = 'tipo_vista') = 1,
    'pranchas_epc.tipo_vista não existe';
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'nos_pnc'
    and column_name = 'produto_industrial_id') = 1,
    'nos_pnc.produto_industrial_id não existe';
  raise notice 'FASE 5 OK: extensões em pranchas/nós';
end $$;

-- 12) Tabelas de hologramas e anotações
do $$
declare
  t text;
  tabelas text[] := array['hologramas_epc', 'prancha_anotacoes'];
begin
  foreach t in array tabelas loop
    assert (select count(*) from information_schema.tables
      where table_schema = 'public' and table_name = t) = 1,
      format('tabela %s não existe', t);
    assert (select rowsecurity from pg_tables
      where schemaname = 'public' and tablename = t) = true,
      format('RLS não habilitado em %s', t);
  end loop;
  raise notice 'FASE 5 OK: hologramas e anotações com RLS';
end $$;

-- ===== FASE 6 =====

-- 13) Fila e autoridade canônicas, sem estruturas redundantes
do $$
declare t text;
begin
 foreach t in array array['porteiro_regras','porteiro_resultados','mcp_escopos','nano_fila'] loop
  if to_regclass('public.'||t) is not null then
   raise exception 'Estrutura paralela não permitida: %',t;
  end if;
 end loop;
 foreach t in array array['enriquecimento_tarefas','loja_mcp_chaves','pair_sessoes','produto_automacao','produto_travas'] loop
  if to_regclass('public.'||t) is null then raise exception 'Infraestrutura canônica ausente: %',t; end if;
 end loop;
 if to_regprocedure('public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,integer,boolean)') is null then
  raise exception 'Reserva individual ausente';
 end if;
 raise notice 'FASE 6 OK: infraestrutura existente preservada, nenhuma fila paralela';
end $$;

-- ===== RESUMO =====
do $$
begin
  raise notice '========================================';
  raise notice 'TODAS AS FASES 1-6 VALIDADAS COM SUCESSO';
  raise notice '========================================';
end $$;
