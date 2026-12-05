-- =============================================================================
-- META Fase 1 — Perfis visuais (entidade #22)
-- Paletas por marca/montadora para MA Display, com fallback Mobis.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

create table public.perfis_visuais (
  id uuid primary key default gen_random_uuid(),
  escopo_tipo text not null check (escopo_tipo in ('marca', 'montadora', 'loja')),
  escopo_id uuid not null,
  nome text not null check (length(btrim(nome)) > 0),

  -- Tokens de cor (CSS custom properties)
  tokens_cor jsonb not null default '{}'::jsonb,
  -- Ex: {"accent": "#164d80", "deep": "#112e4e", "soft": "#eaf1f8"}

  contraste_validado boolean not null default false,
  logotipo_url text,
  logotipo_licenciado boolean not null default false,

  -- Fallback
  fallback_loja boolean not null default false,

  versao int not null default 1,
  aprovado boolean not null default false,
  aprovado_por uuid,
  aprovado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),

  unique (escopo_tipo, escopo_id)
);

comment on table public.perfis_visuais
  is 'Perfil visual (paleta/logo) por marca de peça, montadora de veículo ou loja. Usado pelo MA Display para tematização contextual.';
comment on column public.perfis_visuais.tokens_cor
  is 'JSON com CSS custom properties: {accent, deep, soft, ...}. Ref: R05 mobis_ma_display_oc1224_rev05.html';
comment on column public.perfis_visuais.fallback_loja
  is 'Se true, este é o perfil padrão da loja quando nenhum perfil específico de marca/montadora se aplica.';

create trigger perfis_visuais_atualizado
  before update on public.perfis_visuais
  for each row execute function private.toca_atualizado_em();

-- RLS
alter table public.perfis_visuais enable row level security;

-- Gate META: acesso exclusivamente pelo backend autorizado. Não conceder acesso
-- direto a tabelas de pesquisa, rascunhos, evidências ou auditoria.
revoke all privileges on table public.perfis_visuais from public, anon, authenticated;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists perfis_visuais_publicos on public.perfis_visuais;
-- drop policy if exists perfis_visuais_ver on public.perfis_visuais;
-- drop trigger if exists perfis_visuais_atualizado on public.perfis_visuais;
-- drop table if exists public.perfis_visuais;
