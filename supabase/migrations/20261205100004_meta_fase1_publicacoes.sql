-- =============================================================================
-- META Fase 1 — Publicações (entidade #21 promovida)
-- Complementa, sem substituir o gate `produtos.publicado`, com entidade editorial com
-- slug, versão técnica, estado, revisão, SEO e política de disponibilidade.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

create type public.estado_publicacao as enum (
  'rascunho',
  'em_revisao',
  'aprovada',
  'publicada',
  'despublicada',
  'arquivada'
);

create table public.publicacoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  produto_id uuid not null,
  aplicacao_id uuid references public.pecas_aplicacoes_tecnicas(id) on delete restrict,
  modo text not null default 'catalogo_informativo' check (modo in ('catalogo_informativo', 'oferta_comercial')),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]*[a-z0-9]$' and length(slug) between 3 and 200),
  versao_tecnica int not null default 1 check (versao_tecnica >= 1),
  estado public.estado_publicacao not null default 'rascunho',

  -- SEO
  titulo_seo text check (titulo_seo is null or length(titulo_seo) between 10 and 160),
  descricao_seo text check (descricao_seo is null or length(descricao_seo) between 30 and 500),
  canonical_url text,
  noindex boolean not null default true,

  -- Imagem autorizada para esta publicação
  imagem_id uuid references public.produto_imagens(id) on delete set null,

  -- Política de disponibilidade
  politica_disponibilidade text not null default 'padrao'
    check (politica_disponibilidade in ('padrao', 'manter_url_sem_estoque', 'ocultar_sem_estoque')),

  -- Revisão e auditoria
  revisao_nota text,
  aprovado_por uuid,
  aprovado_em timestamptz,
  publicado_em timestamptz,
  despublicado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),

  foreign key (produto_id, loja_id) references public.produtos(id, loja_id) on delete cascade,
  unique (loja_id, slug)
);

-- Uma ficha mestre e N aplicações editoriais, sem novos itens físicos.
create unique index publicacoes_mestre_uk on public.publicacoes (loja_id, produto_id) where aplicacao_id is null;
create unique index publicacoes_aplicacao_uk on public.publicacoes (loja_id, produto_id, aplicacao_id) where aplicacao_id is not null;

create index publicacoes_estado_idx
  on public.publicacoes (loja_id, estado);
create index publicacoes_produto_idx
  on public.publicacoes (produto_id);

comment on table public.publicacoes
  is 'Publicação por produto/loja com slug estável, versão técnica, estado de publicação separado do ERP, e controle de SEO/disponibilidade. Não substitui o gate comercial existente; aplicação e autorização devem ser validadas pelo servidor.';

-- Trigger para manter atualizado_em
create trigger publicacoes_atualizado
  before update on public.publicacoes
  for each row execute function private.toca_atualizado_em();

-- RLS
alter table public.publicacoes enable row level security;

-- Gate META: acesso exclusivamente pelo backend autorizado. Não conceder acesso
-- direto a tabelas de pesquisa, rascunhos, evidências ou auditoria.
revoke all privileges on table public.publicacoes from public, anon, authenticated;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists publicacoes_publicas on public.publicacoes;
-- drop policy if exists publicacoes_ver on public.publicacoes;
-- drop trigger if exists publicacoes_atualizado on public.publicacoes;
-- drop table if exists public.publicacoes;
-- drop type if exists public.estado_publicacao;
