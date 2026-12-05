-- =============================================================================
-- META Fase 1 — Pranchas EPC e Nós PNC (entidades #16 e #17)
-- Viewer de EPC com coordenadas normalizadas [0,1] e OEM por nó.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

-- Polígonos limitados, normalizados e sem vértices repetidos.
create function private.meta_poligono_normalizado(p jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $meta_poly$
declare n int; i int; j int; x numeric; y numeric; area numeric:=0;
begin
 if p is null then return true; end if;
 if jsonb_typeof(p) is distinct from 'array' then return false; end if;
 n:=jsonb_array_length(p);
 if n<3 or n>64 then return false; end if;
 for i in 0..n-1 loop
  if jsonb_typeof(p->i) is distinct from 'object' or jsonb_typeof(p->i->'x') is distinct from 'number'
     or jsonb_typeof(p->i->'y') is distinct from 'number' then return false; end if;
  x:=(p->i->>'x')::numeric; y:=(p->i->>'y')::numeric;
  if x<0 or x>1 or y<0 or y>1 then return false; end if;
  for j in 0..i-1 loop
   if x=(p->j->>'x')::numeric and y=(p->j->>'y')::numeric then return false; end if;
  end loop;
 end loop;
 for i in 0..n-1 loop
  j:=(i+1)%n;
  area:=area+(p->i->>'x')::numeric*(p->j->>'y')::numeric-(p->j->>'x')::numeric*(p->i->>'y')::numeric;
 end loop;
 return area<>0;
end $meta_poly$;
revoke all on function private.meta_poligono_normalizado(jsonb) from public, anon, authenticated;
grant execute on function private.meta_poligono_normalizado(jsonb) to service_role;

create table public.pranchas_epc (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) > 0),
  versao text,
  versao_id uuid references public.versoes(id) on delete restrict,
  catalogo_codigo text check (catalogo_codigo is null or length(btrim(catalogo_codigo))>0),
  prancha_codigo text check (prancha_codigo is null or length(btrim(prancha_codigo))>0),
  imagem_sha256 text check (imagem_sha256 is null or imagem_sha256 ~ '^[a-f0-9]{64}
  mercado text,
  grupo text,
  imagem_url text,
  largura_px int check (largura_px > 0),
  altura_px int check (altura_px > 0),
  imagem_licenciada boolean not null default false,
  fonte_id uuid references public.fontes(id) on delete set null,
  revisao int not null default 1 check (revisao>0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (not imagem_licenciada or (licenca_fonte_id is not null and licenca_revisada_em is not null and imagem_sha256 is not null and largura_px is not null and altura_px is not null)),
  check (status<>'aprovado' or (versao_id is not null and fonte_id is not null and catalogo_codigo is not null and prancha_codigo is not null)),
  unique (fonte_id,versao_id,catalogo_codigo,prancha_codigo,revisao)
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
  oem_peca_id uuid references public.pecas_ref(id) on delete restrict,
  aplicacao_id uuid references public.pecas_aplicacoes_tecnicas(id) on delete restrict,
  status text not null default 'a_confirmar' check (status in ('a_confirmar','aprovado','rejeitado','revogado')),
  descricao text,

  -- Coordenadas normalizadas [0,1] para overlay SVG
  coord_x numeric(7,6) check (coord_x between 0 and 1),
  coord_y numeric(7,6) check (coord_y between 0 and 1),
  -- Polígono opcional (array de pontos normalizados)
  poligono jsonb,

  evidencia_id uuid references public.evidencias(id) on delete set null,
  fonte_id uuid references public.fontes(id) on delete set null,
  criado_em timestamptz not null default now(),

  check ((coord_x is null) = (coord_y is null)),
  check (private.meta_poligono_normalizado(poligono)),
  check (status<>'aprovado' or (aplicacao_id is not null and oem_peca_id is not null and evidencia_id is not null and fonte_id is not null))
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

alter table public.nos_pnc enable row level security;

-- Gate META: acesso exclusivamente pelo backend autorizado. Não conceder acesso
-- direto a tabelas de pesquisa, rascunhos, evidências ou auditoria.
revoke all privileges on table public.pranchas_epc from public, anon, authenticated;
revoke all privileges on table public.nos_pnc from public, anon, authenticated;


-- Diagnóstico privado, não entrega arquivo nem URL de origem.
grant select on public.pranchas_epc, public.nos_pnc, public.evidencias to service_role;
create function public.meta_matriz_epc(p_loja uuid,p_produto uuid)
returns jsonb language sql stable security invoker set search_path = '' as $meta_epc$
 with matriz as (
  select public.meta_matriz_aplicacoes(p_loja,p_produto) d
 ), apps as (
  select (j->>'aplicacao_id')::uuid id, grupo
  from matriz cross join lateral (values ('brasil'),('internacional'),('revisao')) g(grupo)
  cross join lateral jsonb_array_elements(d->g.grupo) j
 ), linhas as (
  select p.id prancha_id,n.id no_id,a.grupo,
   (a.grupo<>'revisao' and p.status='aprovado' and n.status='aprovado'
      and p.versao_id=ap.versao_id
      and (p.mercado is null or upper(btrim(p.mercado))=upper(btrim(v.mercado)))
      and o.status='aprovado' and o.classe='genuina' and o.montadora_id=m.montadora_id
      and (n.oem_associado is null or n.oem_associado=o.codigo)
      and e.status='confirmada' and e.verificado_em is not null
      and e.tipo_relacionamento='prancha_pnc' and e.relacionamento_id=n.id and e.fonte_id=n.fonte_id) is true as vinculo_documentado,
   p.imagem_licenciada as licenca_registrada,
   p.titulo,p.catalogo_codigo,p.prancha_codigo,p.revisao,p.versao_id,v.mercado,
   p.largura_px,p.altura_px,n.codigo_pnc,n.coord_x,n.coord_y,n.poligono,
   o.codigo oem,ap.id aplicacao_id
  from apps a join public.pecas_aplicacoes_tecnicas ap on ap.id=a.id
  join public.nos_pnc n on n.aplicacao_id=ap.id
  join public.pranchas_epc p on p.id=n.prancha_id
  left join public.versoes v on v.id=ap.versao_id
  left join public.geracoes g on g.id=v.geracao_id
  left join public.modelos m on m.id=g.modelo_id
  left join public.pecas_ref o on o.id=n.oem_peca_id
  left join public.evidencias e on e.id=n.evidencia_id
 )
 select jsonb_build_object('encontrado',(select (d->>'encontrado')::boolean from matriz),
  'nos',coalesce((select jsonb_agg(jsonb_build_object(
    'prancha_id',prancha_id,'no_id',no_id,'aplicacao_id',aplicacao_id,'grupo',grupo,
    'titulo',titulo,'catalogo_codigo',catalogo_codigo,'prancha_codigo',prancha_codigo,
    'revisao',revisao,'versao_id',versao_id,'mercado',mercado,'pnc',codigo_pnc,
    'oem',case when vinculo_documentado then oem end,
    'vinculo_documentado',vinculo_documentado,'licenca_registrada',licenca_registrada,
    'largura_px',case when vinculo_documentado and licenca_registrada then largura_px end,
    'altura_px',case when vinculo_documentado and licenca_registrada then altura_px end,
    'x',case when vinculo_documentado and licenca_registrada then coord_x end,
    'y',case when vinculo_documentado and licenca_registrada then coord_y end,
    'poligono',case when vinculo_documentado and licenca_registrada then poligono end
  ) order by case grupo when 'brasil' then 0 when 'internacional' then 1 else 2 end,prancha_id,no_id) from linhas),'[]'::jsonb),
  'escrita_liberada',false,'publicacao_liberada',false,'midia_liberada',false,
  'escopo','metadados_privados_sem_url_ou_arquivo')
$meta_epc$;
revoke all on function public.meta_matriz_epc(uuid,uuid) from public, anon, authenticated;
grant execute on function public.meta_matriz_epc(uuid,uuid) to service_role;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop function if exists public.meta_matriz_epc(uuid,uuid);
-- drop policy if exists nos_pnc_publicos on public.nos_pnc;
-- drop policy if exists nos_pnc_ver on public.nos_pnc;
-- drop table if exists public.nos_pnc;
-- drop policy if exists pranchas_publicas on public.pranchas_epc;
-- drop policy if exists pranchas_ver on public.pranchas_epc;
-- drop trigger if exists pranchas_epc_atualizado on public.pranchas_epc;
-- drop table if exists public.pranchas_epc;
-- drop function if exists private.meta_poligono_normalizado(jsonb);
),
  licenca_fonte_id uuid references public.fontes(id) on delete restrict,
  licenca_revisada_em timestamptz,
  status text not null default 'a_confirmar' check (status in ('a_confirmar','aprovado','rejeitado','revogado')),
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

  check ((coord_x is null) = (coord_y is null))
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

alter table public.nos_pnc enable row level security;

-- Gate META: acesso exclusivamente pelo backend autorizado. Não conceder acesso
-- direto a tabelas de pesquisa, rascunhos, evidências ou auditoria.
revoke all privileges on table public.pranchas_epc from public, anon, authenticated;
revoke all privileges on table public.nos_pnc from public, anon, authenticated;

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
