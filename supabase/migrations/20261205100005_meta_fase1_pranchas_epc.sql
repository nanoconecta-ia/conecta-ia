-- =============================================================================
-- META Fase 1 — Pranchas EPC e Nós PNC (entidades #16 e #17)
-- Viewer de EPC com coordenadas normalizadas [0,1] e OEM por nó.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

create table public.pranchas_epc (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) > 0),
  versao text,
  mercado text,
  grupo text,
  imagem_url text,
  largura_px int check (largura_px > 0),
  altura_px int check (altura_px > 0),
  imagem_licenciada boolean not null default false,
  fonte_id uuid references public.fontes(id) on delete set null,
  revisao int not null default 1,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.pranchas_epc
  is 'Prancha EPC: diagrama de peças explodido de um fabricante/montadora. Imagem licenciada com dimensões originais.';

create trigger pranchas_epc_atualizado
  before update on public.pranchas_epc
  for each row execute function private.toca_atualizado_em();

create table public.nos_pnc (
  id uuid primary key default gen_random_uuid(),
  prancha_id uuid not null references public.pranchas_epc(id) on delete cascade,
  codigo_pnc text not null check (length(btrim(codigo_pnc)) > 0),
  oem_associado text,
  descricao text,

  -- Coordenadas normalizadas [0,1] para overlay SVG
  coord_x numeric(7,6) check (coord_x between 0 and 1),
  coord_y numeric(7,6) check (coord_y between 0 and 1),
  -- Polígono opcional (array de pontos normalizados)
  poligono jsonb,

  evidencia_id uuid references public.evidencias(id) on delete set null,
  fonte_id uuid references public.fontes(id) on delete set null,
  criado_em timestamptz not null default now(),

  unique (prancha_id, codigo_pnc)
);

create index nos_pnc_oem_idx
  on public.nos_pnc (oem_associado) where oem_associado is not null;
create index nos_pnc_prancha_idx
  on public.nos_pnc (prancha_id);

comment on table public.nos_pnc
  is 'Nó PNC dentro de uma prancha EPC. Coordenadas normalizadas [0,1] para sobreposição em SVG. PNC não é MPN nem globalmente único.';
comment on column public.nos_pnc.poligono
  is 'Array de {x, y} normalizados delimitando a região interativa no diagrama. Ex: [{"x":0.12,"y":0.34},...]';

-- RLS: pranchas e nós são dados técnicos globais
alter table public.pranchas_epc enable row level security;
create policy pranchas_ver on public.pranchas_epc
  for select to authenticated using (true);
create policy pranchas_publicas on public.pranchas_epc
  for select to anon using (imagem_licenciada = true);

alter table public.nos_pnc enable row level security;
create policy nos_pnc_ver on public.nos_pnc
  for select to authenticated using (true);
create policy nos_pnc_publicos on public.nos_pnc
  for select to anon using (true);

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists nos_pnc_publicos on public.nos_pnc;
-- drop policy if exists nos_pnc_ver on public.nos_pnc;
-- drop table if exists public.nos_pnc;
-- drop policy if exists pranchas_publicas on public.pranchas_epc;
-- drop policy if exists pranchas_ver on public.pranchas_epc;
-- drop trigger if exists pranchas_epc_atualizado on public.pranchas_epc;
-- drop table if exists public.pranchas_epc;
