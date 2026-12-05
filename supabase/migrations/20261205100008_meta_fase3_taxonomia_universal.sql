-- =============================================================================
-- META Fase 3 — Taxonomia automotiva universal com atributos por categoria
-- Estende taxonomia_nos com famílias e atributos técnicos variáveis.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

-- 1) Seed de categorias raiz (idempotente, não substitui existentes)
insert into public.taxonomia_nos (slug, nome, ordem, perfil_ramo, campos_obrigatorios)
values
  ('motor', 'Motor', 1, 'autopecas',
    '{"bloco": false, "cabecote": false, "pistao": false, "anel": false, "bronzina": false, "juntas": false, "comando": false, "distribuicao": false, "lubrificacao": false}'::jsonb),
  ('injecao', 'Injeção e Alimentação', 2, 'autopecas',
    '{"sistema": true, "combustivel": true}'::jsonb),
  ('eletrica', 'Elétrica', 3, 'autopecas',
    '{"voltagem": true}'::jsonb),
  ('arrefecimento', 'Arrefecimento', 4, 'autopecas',
    '{"tipo_fluido": false}'::jsonb),
  ('transmissao', 'Transmissão', 5, 'autopecas',
    '{"tipo_cambio": true}'::jsonb),
  ('suspensao', 'Suspensão', 6, 'autopecas',
    '{"posicao": true}'::jsonb),
  ('direcao', 'Direção', 7, 'autopecas',
    '{"tipo_direcao": true}'::jsonb),
  ('freios', 'Freios', 8, 'autopecas',
    '{"posicao": true, "tipo_freio": true}'::jsonb),
  ('filtros', 'Filtros', 9, 'autopecas',
    '{"tipo_filtro": true, "rosca": false, "altura_mm": false, "diametro_mm": false}'::jsonb),
  ('quimicos', 'Químicos e Lubrificação', 10, 'autopecas',
    '{"tipo_fluido": true, "viscosidade": false, "norma": false}'::jsonb)
on conflict (perfil_ramo, slug) do update set
  campos_obrigatorios = coalesce(excluded.campos_obrigatorios, taxonomia_nos.campos_obrigatorios),
  icone = coalesce(excluded.icone, taxonomia_nos.icone)
where taxonomia_nos.campos_obrigatorios is null;

-- 2) Tabela de atributos técnicos por categoria (meta-schema)
create table if not exists public.categoria_atributos (
  id uuid primary key default gen_random_uuid(),
  categoria_id uuid not null references public.taxonomia_nos(id) on delete cascade,
  nome text not null check (length(btrim(nome)) > 0),
  tipo_dado text not null check (tipo_dado in ('texto', 'numero', 'booleano', 'enum', 'faixa')),
  unidade text,
  obrigatorio boolean not null default false,
  valores_enum text[],
  ordem int not null default 0,
  criado_em timestamptz not null default now(),

  unique (categoria_id, nome)
);

comment on table public.categoria_atributos
  is 'Meta-schema: atributos técnicos específicos por categoria da taxonomia. Ex: filtro tem rosca, diâmetro, altura; bronzina tem medida STD/sub, posição, material.';

-- Seed de atributos para Filtros (categoria OC1224)
insert into public.categoria_atributos (categoria_id, nome, tipo_dado, unidade, obrigatorio, ordem)
select t.id, v.nome, v.tipo_dado, v.unidade, v.obrigatorio, v.ordem
from public.taxonomia_nos t
cross join (values
  ('rosca', 'texto', null::text, true, 1),
  ('altura_mm', 'numero', 'mm', true, 2),
  ('diametro_externo_mm', 'numero', 'mm', true, 3),
  ('pressao_bypass_bar', 'numero', 'bar', false, 4),
  ('tipo_vedacao', 'texto', null::text, false, 5),
  ('tipo_filtro', 'enum', null::text, true, 6)
) as v(nome, tipo_dado, unidade, obrigatorio, ordem)
where t.perfil_ramo = 'autopecas' and t.slug = 'filtros'
on conflict (categoria_id, nome) do nothing;

-- Seed de atributos para Motor (bronzina, juntas, etc.)
insert into public.categoria_atributos (categoria_id, nome, tipo_dado, unidade, obrigatorio, ordem)
select t.id, v.nome, v.tipo_dado, v.unidade, v.obrigatorio, v.ordem
from public.taxonomia_nos t
cross join (values
  ('medida', 'enum', null::text, true, 1),
  ('posicao', 'texto', null::text, true, 2),
  ('material', 'texto', null::text, false, 3),
  ('espessura_mm', 'numero', 'mm', false, 4),
  ('furos', 'numero', null::text, false, 5),
  ('cilindros', 'numero', null::text, false, 6)
) as v(nome, tipo_dado, unidade, obrigatorio, ordem)
where t.perfil_ramo = 'autopecas' and t.slug = 'motor'
on conflict (categoria_id, nome) do nothing;

-- RLS
alter table public.categoria_atributos enable row level security;
create policy categoria_atributos_ver on public.categoria_atributos
  for select to authenticated using (true);
create policy categoria_atributos_publicos on public.categoria_atributos
  for select to anon using (true);

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop policy if exists categoria_atributos_publicos on public.categoria_atributos;
-- drop policy if exists categoria_atributos_ver on public.categoria_atributos;
-- drop table if exists public.categoria_atributos;
-- (seeds de taxonomia_nos: não remove, pois podem ter sido editados)
