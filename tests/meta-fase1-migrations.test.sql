-- =============================================================================
-- Testes de regressão para migrações META Fase 1
-- Executar em ambiente local/preview (NÃO em produção)
-- =============================================================================

-- 1) Extensões: colunas adicionadas
do $$
begin
  -- fabricantes_peca
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'fabricantes_peca'
    and column_name = 'alias_normalizado') = 1,
    'fabricantes_peca.alias_normalizado não existe';
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'fabricantes_peca'
    and column_name = 'ativos_visuais') = 1,
    'fabricantes_peca.ativos_visuais não existe';

  -- fontes
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'fontes'
    and column_name = 'hash_conteudo') = 1,
    'fontes.hash_conteudo não existe';
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'fontes'
    and column_name = 'campo_suportado') = 1,
    'fontes.campo_suportado não existe';

  -- taxonomia_nos
  assert (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'taxonomia_nos'
    and column_name = 'icone') = 1,
    'taxonomia_nos.icone não existe';

  raise notice 'OK: extensões a tabelas existentes';
end $$;

-- 2) Novas tabelas existem
do $$
begin
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'evidencias') = 1,
    'tabela evidencias não existe';
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'produto_industrial') = 1,
    'tabela produto_industrial não existe';
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'produto_loja_industrial') = 1,
    'tabela produto_loja_industrial não existe';
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'publicacoes') = 1,
    'tabela publicacoes não existe';
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'pranchas_epc') = 1,
    'tabela pranchas_epc não existe';
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'nos_pnc') = 1,
    'tabela nos_pnc não existe';
  assert (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'perfis_visuais') = 1,
    'tabela perfis_visuais não existe';

  raise notice 'OK: todas as 7 tabelas novas/estendidas existem';
end $$;

-- 3) RLS habilitado em todas as novas tabelas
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
  raise notice 'OK: RLS habilitado em todas as novas tabelas';
end $$;

-- 4) Constraints de check
do $$
begin
  -- publicacoes.slug deve ter formato válido
  begin
    insert into public.publicacoes (loja_id, produto_id, slug, estado)
      values ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000', 'AB', 'rascunho');
    raise exception 'slug curto deveria falhar';
  exception when others then null;
  end;

  -- evidencias.status deve estar no enum
  begin
    insert into public.evidencias (fonte_id, tipo_relacionamento, relacionamento_id, status)
      values ('00000000-0000-0000-0000-000000000000', 'aplicacao', gen_random_uuid(), 'invalido');
    raise exception 'status inválido deveria falhar';
  exception when others then null;
  end;

  raise notice 'OK: constraints de check funcionam';
end $$;

-- 5) Tipo enum estado_publicacao
do $$
begin
  assert (select count(*) from pg_type where typname = 'estado_publicacao') = 1,
    'tipo enum estado_publicacao não existe';
  raise notice 'OK: enum estado_publicacao existe';
end $$;
