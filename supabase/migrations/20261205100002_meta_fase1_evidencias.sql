-- =============================================================================
-- META Fase 1 — Tabela de evidências (entidade #15)
-- Uma relação pode ter múltiplas evidências independentes.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

create table public.evidencias (
  id uuid primary key default gen_random_uuid(),
  fonte_id uuid not null references public.fontes(id) on delete restrict,

  -- Polimorfismo controlado: qual tabela e qual registro esta evidência suporta
  tipo_relacionamento text not null check (tipo_relacionamento in (
    'aplicacao', 'oem', 'intercambio', 'especificacao',
    'fornecedor_oem', 'produto_peca_ref', 'publicacao', 'prancha_pnc'
  )),
  relacionamento_id uuid not null,

  campo text,
  trecho text,
  hash_trecho text,
  pagina text,
  confianca numeric(3,2) check (confianca between 0 and 1),
  status text not null default 'a_confirmar'
    check (status in ('a_confirmar', 'confirmada', 'rejeitada', 'revogada')),
  verificado_em timestamptz,
  verificado_por uuid,
  criado_em timestamptz not null default now()
);

create index evidencias_relacionamento_idx
  on public.evidencias (tipo_relacionamento, relacionamento_id);
create index evidencias_fonte_idx
  on public.evidencias (fonte_id);
create index evidencias_status_idx
  on public.evidencias (status) where status = 'confirmada';

comment on table public.evidencias
  is 'Evidência individual vinculada a qualquer relação técnica. Uma relação pode ter N evidências de fontes distintas.';

-- RLS: evidências técnicas são globais (leitura por qualquer autenticado)
alter table public.evidencias enable row level security;
create policy evidencias_ver on public.evidencias
  for select to authenticated using (true);
create policy evidencias_publicas on public.evidencias
  for select to anon using (status = 'confirmada');

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists evidencias_publicas on public.evidencias;
-- drop policy if exists evidencias_ver on public.evidencias;
-- drop table if exists public.evidencias;
