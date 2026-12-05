-- =============================================================================
-- META Fase 1 — Perfis visuais (entidade #22)
-- Paletas por marca/montadora para MA Display, com fallback Mobis.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

create table public.perfis_visuais (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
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

  versao int not null default 1 check (versao > 0),
  aprovado boolean not null default false,
  aprovado_por uuid,
  aprovado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),

  check (not aprovado or (aprovado_por is not null and aprovado_em is not null and contraste_validado)),
  check (not fallback_loja or (escopo_tipo='loja' and escopo_id=loja_id)),
  check (escopo_tipo<>'loja' or escopo_id=loja_id),
  check (jsonb_typeof(tokens_cor)='object'),
  unique (loja_id, escopo_tipo, escopo_id)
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


-- Projeção de cores da ficha, exclusivamente pelo servidor existente.
-- Não altera a identidade institucional, não devolve logos, UUIDs ou dados do aprovador.
grant select on public.perfis_visuais to service_role;
create function public.meta_perfis_ficha(p_loja uuid,p_produto uuid)
returns jsonb language sql stable security invoker set search_path='' as $meta_perfis$
 with alvo as (
  select p.id from public.produtos p join public.lojas l on l.id=p.loja_id
  where p.loja_id=p_loja and p.id=p_produto and p.publicado and p.situacao='A' and l.ativa
 ), diretas as (
  select distinct pr.fabricante_id
  from alvo a join public.produto_pecas_ref pp on pp.produto_id=a.id and pp.loja_id=p_loja
  join public.pecas_ref pr on pr.id=pp.peca_id
  where pp.relacao='e_esta_peca' and pp.status='aprovado' and pr.status='aprovado'
 ), marcas as (
  select f.id,f.nome from public.fabricantes_peca f
  where f.id in (select fabricante_id from diretas)
    and (select count(*) from diretas)=1
 ), aplicacoes as (
  select j from alvo cross join lateral jsonb_array_elements(public.meta_matriz_aplicacoes(p_loja,p_produto)->'brasil') j
 ), montadoras as (
  select distinct m.id,m.nome from aplicacoes a
  join public.versoes v on v.id=(a.j->>'versao_id')::uuid
  join public.geracoes g on g.id=v.geracao_id
  join public.modelos mo on mo.id=g.modelo_id
  join public.montadoras m on m.id=mo.montadora_id
  where exists(select 1 from public.produto_aplicacoes pub
    where pub.loja_id=p_loja and pub.produto_id=p_produto and pub.status='aprovado' and pub.modelo_id=mo.id)
 ), escopos as (
  select 'marca'::text tipo,id,nome from marcas
  union all select 'montadora',id,nome from montadoras
 ), aprovados as (
  select e.tipo,e.nome,p.tokens_cor from escopos e
  join public.perfis_visuais p on p.loja_id=p_loja and p.escopo_tipo=e.tipo and p.escopo_id=e.id
  where p.aprovado and p.contraste_validado and p.aprovado_em is not null
    and exists(select 1 from public.usuarios_loja u where u.loja_id=p_loja and u.user_id=p.aprovado_por and u.papel='lojista')
    and p.tokens_cor->>'accent' ~ '^#[0-9a-fA-F]{6}$'
    and p.tokens_cor->>'deep' ~ '^#[0-9a-fA-F]{6}$'
    and p.tokens_cor->>'soft' ~ '^#[0-9a-fA-F]{6}$'
 )
 select coalesce(jsonb_agg(jsonb_build_object('tipo',tipo,'nome',nome,
  'accent',tokens_cor->>'accent','deep',tokens_cor->>'deep','soft',tokens_cor->>'soft')
  order by tipo,nome),'[]'::jsonb) from aprovados
$meta_perfis$;
revoke all on function public.meta_perfis_ficha(uuid,uuid) from public, anon, authenticated;
grant execute on function public.meta_perfis_ficha(uuid,uuid) to service_role;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop function if exists public.meta_perfis_ficha(uuid,uuid);
-- drop policy if exists perfis_visuais_publicos on public.perfis_visuais;
-- drop policy if exists perfis_visuais_ver on public.perfis_visuais;
-- drop trigger if exists perfis_visuais_atualizado on public.perfis_visuais;
-- drop table if exists public.perfis_visuais;
