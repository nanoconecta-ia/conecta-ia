-- =============================================================================
-- META Fase 6 — Porteiro gateway, escopos MCP e fila do Nano
-- Estende a infraestrutura de agente existente com regras de portão,
-- escopos de autorização MCP e fila de enriquecimento do Nano.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

-- 1) Regras do porteiro (gates de qualidade por estágio do produto)
create table if not exists public.porteiro_regras (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) > 0),
  categoria text not null check (categoria in (
    'identidade', 'fiscal', 'taxonomia', 'descricao',
    'imagem', 'oem', 'aplicacao', 'intercambio',
    'publicacao', 'seo'
  )),
  expressao_sql text not null,
  severidade text not null default 'bloqueia'
    check (severidade in ('bloqueia', 'alerta', 'informativo')),
  mensagem_falha text not null,
  ordem int not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),

  unique (nome)
);

comment on table public.porteiro_regras
  is 'Regras do Porteiro: cada regra é um gate SQL que valida um aspecto do produto antes de avançar de estágio. bloqueia = não pode publicar; alerta = pode publicar com ressalva; informativo = apenas exibe.';

-- Seed de regras fundamentais
insert into public.porteiro_regras (nome, categoria, expressao_sql, severidade, mensagem_falha, ordem)
values
  ('sku_obrigatorio', 'identidade',
   'sku is not null and length(btrim(sku)) > 0',
   'bloqueia', 'SKU é obrigatório', 1),
  ('nome_minimo', 'descricao',
   'nome is not null and length(btrim(nome)) >= 5',
   'bloqueia', 'Nome do produto deve ter no mínimo 5 caracteres', 2),
  ('ncm_formato', 'fiscal',
   'ncm is null or ncm ~ ''^[0-9]{8}$''',
   'bloqueia', 'NCM deve ter exatamente 8 dígitos', 3),
  ('gtin_valido', 'identidade',
   'gtin is null or length(gtin) in (8, 12, 13, 14)',
   'bloqueia', 'GTIN deve ter 8, 12, 13 ou 14 dígitos', 4),
  ('imagem_antes_publicar', 'imagem',
   'exists(select 1 from produto_imagens pi where pi.produto_id = p.id and pi.principal = true)',
   'alerta', 'Produto sem imagem principal (placeholder será usado)', 5),
  ('slug_antes_publicar', 'publicacao',
   'exists(select 1 from publicacoes pub where pub.produto_id = p.id and pub.slug is not null)',
   'bloqueia', 'Slug de publicação é obrigatório', 6)
on conflict (nome) do nothing;

-- 2) Resultado de validação do porteiro (log por produto)
create table if not exists public.porteiro_resultados (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  produto_id uuid not null references public.produtos(id) on delete cascade,
  regra_id uuid not null references public.porteiro_regras(id) on delete cascade,
  passou boolean not null,
  valor_encontrado text,
  validado_em timestamptz not null default now()
);
create index if not exists porteiro_resultados_produto_idx
  on public.porteiro_resultados (produto_id, validado_em desc);
create index if not exists porteiro_resultados_loja_idx
  on public.porteiro_resultados (loja_id, passou) where not passou;

-- 3) Escopos MCP (autorização granular por ferramenta)
create table if not exists public.mcp_escopos (
  id uuid primary key default gen_random_uuid(),
  ferramenta text not null check (ferramenta ~ '^[a-z_]+(\.[a-z_]+)+$'),
  descricao text not null,
  tipo_acesso text not null check (tipo_acesso in ('leitura', 'proposta', 'escrita_aprovada')),
  requer_aprovacao boolean not null default true,
  nivel_risco_minimo text not null default 'MEDIUM'
    check (nivel_risco_minimo in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  campos_protegidos text[] not null default '{}',
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),

  unique (ferramenta)
);

comment on table public.mcp_escopos
  is 'Registro de ferramentas MCP com nível de acesso e campos protegidos. Escrita só via proposta aprovada; campos_protegidos nunca são alterados sem aprovação humana.';

-- Seed de escopos MCP do catálogo Conecta.IA
insert into public.mcp_escopos (ferramenta, descricao, tipo_acesso, requer_aprovacao, nivel_risco_minimo, campos_protegidos)
values
  ('bling.produtos.consultar', 'Consulta de produtos no Bling', 'leitura', false, 'LOW', '{}'),
  ('bling.produtos.preparar_atualizacao', 'Proposta de atualização de produto', 'proposta', true, 'MEDIUM', '{"preco", "custo", "estoque"}'),
  ('bling.produtos.preparar_cadastro', 'Proposta de novo cadastro no Bling', 'proposta', true, 'HIGH', '{}'),
  ('bling.produtos.preparar_alteracao_preco', 'Proposta de alteração de preço', 'proposta', true, 'CRITICAL', '{"preco", "preco_custo"}'),
  ('conecta.catalogo.ver', 'Visualização do catálogo enriquecido', 'leitura', false, 'LOW', '{}'),
  ('conecta.enriquecimento.propor', 'Proposta de enriquecimento', 'proposta', true, 'MEDIUM', '{}'),
  ('conecta.publicacao.preparar', 'Preparação de publicação', 'proposta', true, 'HIGH', '{"slug", "estado", "noindex"}'),
  ('conecta.imagem.propor', 'Proposta de imagem', 'proposta', true, 'MEDIUM', '{"principal", "aprovada"}'),
  ('conecta.aplicacao.propor', 'Proposta de aplicação técnica', 'proposta', true, 'HIGH', '{}'),
  ('conecta.codigo.propor', 'Proposta de código OEM/referência', 'proposta', true, 'HIGH', '{}')
on conflict (ferramenta) do nothing;

-- 4) Fila de enriquecimento do Nano (priorizada, com deadline)
create table if not exists public.nano_fila (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  produto_id uuid not null references public.produtos(id) on delete cascade,
  tipo text not null check (tipo in (
    'enriquecimento_basico', 'oem_pesquisa', 'aplicacao_pesquisa',
    'imagem_busca', 'intercambio_verificacao', 'publicacao_preparacao',
    'porteiro_validacao'
  )),
  prioridade int not null default 5 check (prioridade between 1 and 10),
  agente_preferido text check (agente_preferido in ('integrado', 'nanoshell', 'automatico')),
  deadline_segundos int default 15,
  tentativas int not null default 0,
  max_tentativas int not null default 3,
  estado text not null default 'pendente'
    check (estado in ('pendente', 'em_andamento', 'concluido', 'falhou', 'cancelado')),
  reivindicado_por text,
  reivindicado_em timestamptz,
  concluido_em timestamptz,
  resultado jsonb,
  erro text,
  criado_em timestamptz not null default now(),

  unique (loja_id, produto_id, tipo, estado)
);

create index if not exists nano_fila_pendentes_idx
  on public.nano_fila (loja_id, estado, prioridade desc, criado_em)
  where estado = 'pendente';

comment on table public.nano_fila
  is 'Fila de tarefas de enriquecimento do Nano. Agente integrado ou NanoShell reivindica e processa. Deadline padrão 15s por SKU.';

-- 5) RLS em todas as tabelas
alter table public.porteiro_regras enable row level security;
create policy porteiro_regras_ver on public.porteiro_regras
  for select to authenticated using (true);

alter table public.porteiro_resultados enable row level security;
create policy porteiro_resultados_ver on public.porteiro_resultados
  for select to authenticated
  using (private.pode_ver_loja(loja_id));

alter table public.mcp_escopos enable row level security;
create policy mcp_escopos_ver on public.mcp_escopos
  for select to authenticated using (true);

alter table public.nano_fila enable row level security;
create policy nano_fila_ver on public.nano_fila
  for select to authenticated
  using (private.pode_ver_loja(loja_id));

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists nano_fila_ver on public.nano_fila;
-- drop table if exists public.nano_fila;
-- drop policy if exists mcp_escopos_ver on public.mcp_escopos;
-- drop table if exists public.mcp_escopos;
-- drop policy if exists porteiro_resultados_ver on public.porteiro_resultados;
-- drop table if exists public.porteiro_resultados;
-- drop policy if exists porteiro_regras_ver on public.porteiro_regras;
-- drop table if exists public.porteiro_regras;
