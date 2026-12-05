-- =============================================================================
-- META Fase 1 — Produto industrial (entidade #3) e vínculo loja (entidade #4)
-- Peça técnica independente do SKU comercial do ERP.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

create table public.produto_industrial (
  id uuid primary key default gen_random_uuid(),
  fabricante_id uuid not null references public.fabricantes_peca(id) on delete restrict,
  mpn_normalizado text not null check (length(btrim(mpn_normalizado)) > 0),
  mpn_original text not null check (length(btrim(mpn_original)) > 0),
  gtin text check (gtin is null or length(gtin) in (8, 12, 13, 14)),
  categoria_id uuid references public.taxonomia_nos(id) on delete set null,
  descricao_tecnica text,
  especificacoes_versao int not null default 1,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),

  unique (fabricante_id, mpn_normalizado)
);

create index produto_industrial_mpn_idx
  on public.produto_industrial (mpn_normalizado);
create index produto_industrial_gtin_idx
  on public.produto_industrial (gtin) where gtin is not null;

comment on table public.produto_industrial
  is 'Identidade industrial da peça (fabricante + MPN). Independente do SKU comercial do ERP. Uma peça industrial pode estar em N lojas via produto_loja_industrial.';

-- Vínculo loja ↔ peça industrial (entidade #4)
create table public.produto_loja_industrial (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  produto_id uuid not null,
  produto_industrial_id uuid not null references public.produto_industrial(id) on delete restrict,
  aprovado boolean not null default false,
  aprovado_por uuid,
  aprovado_em timestamptz,
  criado_em timestamptz not null default now(),

  foreign key (produto_id, loja_id) references public.produtos(id, loja_id) on delete cascade,
  unique (loja_id, produto_id, produto_industrial_id)
);

create index produto_loja_industrial_loja_idx
  on public.produto_loja_industrial (loja_id, produto_id);

comment on table public.produto_loja_industrial
  is 'Vínculo entre SKU comercial (produto da loja) e peça industrial. Cada SKU pode vincular a 1+ peças industriais (kits), cada peça pode estar em N lojas.';

-- RLS
alter table public.produto_industrial enable row level security;

alter table public.produto_loja_industrial enable row level security;

-- Gate META: acesso exclusivamente pelo backend autorizado. Não conceder acesso
-- direto a tabelas de pesquisa, rascunhos, evidências ou auditoria.
revoke all privileges on table public.produto_industrial from public, anon, authenticated;
revoke all privileges on table public.produto_loja_industrial from public, anon, authenticated;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists produto_loja_ind_ver on public.produto_loja_industrial;
-- drop table if exists public.produto_loja_industrial;
-- drop policy if exists produto_industrial_publico on public.produto_industrial;
-- drop policy if exists produto_industrial_ver on public.produto_industrial;
-- drop table if exists public.produto_industrial;
