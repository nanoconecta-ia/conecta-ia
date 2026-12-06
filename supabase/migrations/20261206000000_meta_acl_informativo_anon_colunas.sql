-- =============================================================================
-- META — ACL de modo informativo: anon nao le as 14 colunas restritas
-- Candidata em Draft. NAO executar em banco hospedado (migracao local/CI apenas).
--
-- Problema: 20261013000003/20261013000006 concedem SELECT em NIVEL DE TABELA para
-- anon em public.produtos, e 20261014000002 em public.produto_codigos e
-- public.produto_aplicacoes. O grant de tabela expoe TODAS as colunas, inclusive
-- as 14 colunas restritas comprovadas com SELECT efetivo anon (banco descartavel):
--   produtos: bling_id, pai_bling_id, categoria_bling_id, campos_customizados,
--             embalagem, versao_origem, preco, estoque               (8)
--   produto_codigos:    mcp_tarefa_id, mcp_tentativa, mcp_agente      (3)
--   produto_aplicacoes: mcp_tarefa_id, mcp_tentativa, mcp_agente      (3)
-- O gate scripts/tests/meta-privacidade-gate.sql e o REST
-- scripts/tests/meta-privacidade-rest-local.mjs reprovam exatamente essa exposicao.
--
-- Correcao: trocar o grant de SELECT de TABELA por grant de SELECT de COLUNA
-- nessas 3 tabelas, escondendo de anon as colunas comerciais (preco/estoque), de
-- integracao Bling (bling_id, pai_bling_id, categoria_bling_id, campos_customizados,
-- embalagem, versao_origem) e de rastreio interno MCP (mcp_tarefa_id, mcp_tentativa,
-- mcp_agente). Alinha a regra mestre "catalogo informativo sem preco": o preco do
-- Bling nunca vaza para o payload publico anon.
--
-- NAO CLOBBERAR restricoes ja existentes: so sao tocadas tabelas onde anon HOJE
-- le alguma coluna restrita (grant de tabela). Tabelas ja restritas por coluna
-- (produto_imagens: url_original e arquivo escondidos em 20261014000003/
-- 20261103000004; produto_bula: aprovada_por) ou totalmente privadas a anon
-- (produto_enriquecimento, conecta_midia_pendentes) NAO sao tocadas: nada e
-- reexposto nem concedido a anon. A lista reconcedida e exatamente o que anon JA
-- le hoje MENOS as colunas restritas, preservando grants de coluna existentes.
--
-- Escopo: SOMENTE o papel anon. authenticated (lojista logado) e service_role
-- (servidor; loja-publica/MA Display usam service_role) permanecem inalterados.
-- Nao altera dados, linhas nem politicas RLS. RLS continua obrigatoria e separada.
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
              'embalagem','versao_origem','preco','estoque']::text[]),
      ('produto_codigos',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente']::text[]),
      ('produto_aplicacoes',
        array['mcp_tarefa_id','mcp_tentativa','mcp_agente']::text[])
    ) as t(tabela, sensiveis)
  loop
    if to_regclass('public.'||alvo.tabela) is null then
      continue;
    end if;
    -- So converter se anon HOJE le alguma coluna restrita que existe na tabela
    -- (indica grant de nivel de tabela). Caso contrario, nada a corrigir: nao
    -- revogar nem reconceder, para nao reexpor colunas ja escondidas por coluna
    -- nem conceder acesso a uma tabela que anon nunca teve.
    if not exists (
      select 1
      from unnest(alvo.sensiveis) as s
      where exists (
        select 1 from pg_attribute a
        join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = alvo.tabela
          and a.attname = s and a.attnum > 0 and not a.attisdropped
      )
      and has_column_privilege('anon', 'public.'||alvo.tabela, s, 'SELECT')
    ) then
      continue;
    end if;
    -- Reconceder SELECT apenas nas colunas que anon JA le hoje e que NAO sao
    -- restritas. has_column_privilege e avaliado antes do revoke (reflete o grant
    -- de tabela); colunas ja escondidas por coluna nao entram na lista.
    lista := '';
    for col in
      select a.attname
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = alvo.tabela
        and a.attnum > 0 and not a.attisdropped
        and not (a.attname = any(alvo.sensiveis))
        and has_column_privilege('anon', 'public.'||alvo.tabela, a.attname, 'SELECT')
      order by a.attnum
    loop
      lista := lista || case when lista = '' then '' else ',' end || quote_ident(col.attname);
    end loop;
    execute format('revoke select on public.%I from anon', alvo.tabela);
    if lista <> '' then
      execute format('grant select (%s) on public.%I to anon', lista, alvo.tabela);
    end if;
  end loop;
end $meta_acl_informativo$;

-- DOWN (reversao manual, nao automatica):
--   grant select on public.produtos, public.produto_codigos, public.produto_aplicacoes to anon;
-- Nao apagar colunas nem dados para forcar rollback.
