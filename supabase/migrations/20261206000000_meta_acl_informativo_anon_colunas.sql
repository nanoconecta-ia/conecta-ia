-- =============================================================================
-- META — ACL de modo informativo: anon nao le colunas comerciais nem internas
-- Candidata em Draft. NAO executar em banco hospedado (migracao local/CI apenas).
--
-- Problema: 20261013000003/20261013000006 concedem SELECT em NIVEL DE TABELA para
-- anon em public.produtos (e 20261014000002 em produto_codigos/produto_aplicacoes),
-- expondo a anon TODAS as colunas, inclusive preco, estoque, bling_id e os campos
-- de rastreio MCP adicionados depois. O gate scripts/tests/meta-privacidade-gate.sql
-- reprova exatamente essa exposicao.
--
-- Correcao: trocar o grant de SELECT de TABELA por grant de SELECT de COLUNA,
-- escondendo de anon as colunas comerciais (preco/estoque), de integracao Bling
-- (bling_id, pai_bling_id, categoria_bling_id, campos_customizados, embalagem,
-- versao_origem) e de rastreio interno (mcp_*, storage_path, criado_por,
-- arquivo_original_path, direitos_referencia). Alinha a regra mestre "catalogo
-- informativo sem preco": o preco do Bling nunca vaza para o payload publico.
--
-- Escopo: SOMENTE o papel anon. authenticated (lojista logado) e service_role
-- (servidor) permanecem inalterados. Nao altera dados, linhas nem politicas RLS.
-- Reversivel: reconceder SELECT de tabela a anon nas tabelas abaixo.
-- =============================================================================
do $meta_acl_informativo$
declare
  alvo record;
  col record;
  lista text;
begin
  for alvo in
    select * from (values
      ('produtos'::text,
        array['bling_id','pai_bling_id','categoria_bling_id','campos_customizados',
              'embalagem','preco','estoque','versao_origem']::text[]),
      ('produto_codigos',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por',
              'arquivo_original_path','direitos_referencia']::text[]),
      ('produto_aplicacoes',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por',
              'arquivo_original_path','direitos_referencia']::text[]),
      ('produto_enriquecimento',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por',
              'arquivo_original_path','direitos_referencia']::text[]),
      ('produto_imagens',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por',
              'arquivo_original_path','direitos_referencia']::text[]),
      ('produto_bula',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por',
              'arquivo_original_path','direitos_referencia']::text[]),
      ('conecta_midia_pendentes',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por',
              'arquivo_original_path','direitos_referencia']::text[])
    ) as t(tabela, sensiveis)
  loop
    if to_regclass('public.'||alvo.tabela) is null then
      continue;
    end if;
    -- 1) remover o SELECT de tabela inteira concedido a anon (no-op se nao houver)
    execute format('revoke select on public.%I from anon', alvo.tabela);
    -- 2) reconceder SELECT apenas nas colunas NAO-sensiveis que existem na tabela
    lista := '';
    for col in
      select a.attname
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = alvo.tabela
        and a.attnum > 0 and not a.attisdropped
        and not (a.attname = any(alvo.sensiveis))
      order by a.attnum
    loop
      lista := lista || case when lista = '' then '' else ',' end || quote_ident(col.attname);
    end loop;
    if lista <> '' then
      execute format('grant select (%s) on public.%I to anon', lista, alvo.tabela);
    end if;
  end loop;
end $meta_acl_informativo$;

-- DOWN (reversao manual, nao automatica):
--   grant select on public.produtos, public.produto_codigos, public.produto_aplicacoes,
--     public.produto_enriquecimento, public.produto_imagens, public.produto_bula,
--     public.conecta_midia_pendentes to anon;
-- Nao apagar colunas nem dados para forcar rollback.
