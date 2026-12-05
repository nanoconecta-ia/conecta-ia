-- =============================================================================
-- META Fase 5 — Hologramas EPC, camadas de exibição e anotações PNC
-- Complementa pranchas_epc e nos_pnc (criados na Fase 1) com suporte a
-- overlay SVG, camadas de visualização, mapeamento de componentes industriais
-- e anotações posicionadas.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

-- 1) Estender pranchas_epc com metadados de exibição (colunas ausentes na Fase 1)
alter table public.pranchas_epc
  add column if not exists montadora_id uuid references public.montadoras(id),
  add column if not exists modelo_referencia text,
  add column if not exists sistema text,
  add column if not exists tipo_vista text
    check (tipo_vista is null or tipo_vista in ('explodida', 'corte', 'montagem', 'esquema', 'foto')),
  add column if not exists camadas jsonb default '[]'::jsonb,
  add column if not exists metadados_svg jsonb;

comment on column public.pranchas_epc.camadas
  is 'Array de camadas de overlay: [{nome, visivel, opacidade, tipo}]. Cada camada corresponde a um grupo SVG.';
comment on column public.pranchas_epc.metadados_svg
  is 'Metadados do SVG base: viewBox, proporção, resolução original, formato.';

-- 2) Estender nos_pnc com dados de componente e display (colunas ausentes na Fase 1)
--    GPT Fase 1 já criou: descricao, coord_x, coord_y, poligono, aplicacao_id (→pecas_aplicacoes_tecnicas)
alter table public.nos_pnc
  add column if not exists quantidade int default 1 check (quantidade > 0),
  add column if not exists produto_industrial_id uuid references public.produto_industrial(id),
  add column if not exists camada text,
  add column if not exists estilo_destaque jsonb,
  add column if not exists ordem_montagem int;

comment on column public.nos_pnc.produto_industrial_id
  is 'Vincula o nó PNC a um produto industrial para navegação direta.';
comment on column public.nos_pnc.estilo_destaque
  is 'Override de estilo para hover/seleção: {cor_borda, cor_preenchimento, opacidade, animacao}.';

-- 3) Tabela de hologramas (overlays compostos sobre uma prancha)
create table if not exists public.hologramas_epc (
  id uuid primary key default gen_random_uuid(),
  prancha_id uuid not null references public.pranchas_epc(id) on delete cascade,
  titulo text not null check (length(btrim(titulo)) > 0),
  tipo text not null check (tipo in ('navegacao', 'montagem', 'diagnostico', 'comparacao')),
  config_visual jsonb not null default '{}'::jsonb,
  nos_destacados uuid[] not null default '{}',
  sequencia_montagem jsonb,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.hologramas_epc
  is 'Overlay interativo sobre uma prancha EPC. Cada holograma define um modo de visualização com destaque de nós específicos.';

create trigger hologramas_epc_atualizado
  before update on public.hologramas_epc
  for each row execute function private.toca_atualizado_em();

-- 4) Anotações de prancha (notas técnicas posicionadas)
create table if not exists public.prancha_anotacoes (
  id uuid primary key default gen_random_uuid(),
  prancha_id uuid not null references public.pranchas_epc(id) on delete cascade,
  no_pnc_id uuid references public.nos_pnc(id) on delete set null,
  tipo text not null check (tipo in ('nota', 'alerta', 'especificacao', 'torque', 'sequencia')),
  texto text not null check (length(btrim(texto)) > 0),
  coord_x numeric(7,6) check (coord_x between 0 and 1),
  coord_y numeric(7,6) check (coord_y between 0 and 1),
  visivel_publico boolean not null default false,
  criado_em timestamptz not null default now()
);

-- 5) RLS — seguindo o padrão de segurança endurecido do GPT (revoke + grant seletivo)
alter table public.hologramas_epc enable row level security;
revoke all privileges on table public.hologramas_epc from public, anon, authenticated;
-- Leitura por autenticados; anon vê apenas ativos
create policy hologramas_epc_ver on public.hologramas_epc
  for select to authenticated using (true);
create policy hologramas_epc_publicos on public.hologramas_epc
  for select to anon using (ativo = true);

alter table public.prancha_anotacoes enable row level security;
revoke all privileges on table public.prancha_anotacoes from public, anon, authenticated;
-- Leitura por autenticados; anon vê apenas públicas
create policy prancha_anotacoes_ver on public.prancha_anotacoes
  for select to authenticated using (true);
create policy prancha_anotacoes_publicas on public.prancha_anotacoes
  for select to anon using (visivel_publico = true);

-- 6) Índices de desempenho
create index if not exists hologramas_epc_prancha_idx
  on public.hologramas_epc (prancha_id) where ativo = true;
create index if not exists prancha_anotacoes_prancha_idx
  on public.prancha_anotacoes (prancha_id);
create index if not exists nos_pnc_produto_industrial_idx
  on public.nos_pnc (produto_industrial_id) where produto_industrial_id is not null;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists prancha_anotacoes_publicas on public.prancha_anotacoes;
-- drop policy if exists prancha_anotacoes_ver on public.prancha_anotacoes;
-- drop table if exists public.prancha_anotacoes;
-- drop trigger if exists hologramas_epc_atualizado on public.hologramas_epc;
-- drop policy if exists hologramas_epc_publicos on public.hologramas_epc;
-- drop policy if exists hologramas_epc_ver on public.hologramas_epc;
-- drop table if exists public.hologramas_epc;
-- alter table public.nos_pnc
--   drop column if exists ordem_montagem,
--   drop column if exists estilo_destaque,
--   drop column if exists camada,
--   drop column if exists produto_industrial_id,
--   drop column if exists quantidade;
-- alter table public.pranchas_epc
--   drop column if exists metadados_svg,
--   drop column if exists camadas,
--   drop column if exists tipo_vista,
--   drop column if exists sistema,
--   drop column if exists modelo_referencia,
--   drop column if exists montadora_id;
