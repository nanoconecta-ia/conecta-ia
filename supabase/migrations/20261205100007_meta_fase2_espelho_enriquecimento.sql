-- =============================================================================
-- META Fase 2 — Proteção de enriquecimento no espelho + proveniência fiscal
-- O sync do Bling atualiza APENAS campos ERP; dados enriquecidos são preservados.
-- Branch: claude/intelligent-babbage-sk515d
-- =============================================================================

-- 1) Campos de proveniência fiscal em produtos
alter table public.produtos
  add column if not exists ncm text,
  add column if not exists cest text,
  add column if not exists origem_fiscal text,
  add column if not exists tipo_tributacao text,
  add column if not exists sync_lote_id uuid,
  add column if not exists sync_hash text,
  add column if not exists duplicado boolean not null default false,
  add column if not exists mestre_id uuid references public.produto_mestre(id) on delete set null;

create index if not exists produtos_mestre_idx
  on public.produtos (mestre_id) where mestre_id is not null;
create index if not exists produtos_duplicado_idx
  on public.produtos (loja_id) where duplicado = true;
create index if not exists produtos_ncm_idx
  on public.produtos (ncm) where ncm is not null;

comment on column public.produtos.ncm
  is 'NCM do Bling. Dado fiscal — não alterar por enriquecimento sem aprovação do contador.';
comment on column public.produtos.sync_hash
  is 'Hash do payload Bling recebido. Para detectar mudança real vs reprocessamento idempotente.';
comment on column public.produtos.duplicado
  is 'Marcado quando SKU ativo conflita com outro bling_id. Duplicado não aparece no público.';
comment on column public.produtos.mestre_id
  is 'Vínculo com produto_mestre quando houver consolidação de identidade.';

-- 2) Campos de preservação de enriquecimento
alter table public.produtos
  add column if not exists enriquecido_em timestamptz,
  add column if not exists enriquecimento_versao int not null default 0;

comment on column public.produtos.enriquecido_em
  is 'Timestamp do último enriquecimento. Se mais recente que sincronizado_em, o sync deve preservar campos enriquecidos.';
comment on column public.produtos.enriquecimento_versao
  is 'Versão monotônica do enriquecimento. Incrementa a cada enriquecimento aprovado.';

-- 3) View para detectar divergência de preço/estoque entre ERP e publicação
create or replace view public.divergencias_espelho as
select
  p.id as produto_id,
  p.loja_id,
  p.sku,
  p.bling_id,
  p.preco as preco_erp,
  p.estoque as estoque_erp,
  p.situacao,
  p.sincronizado_em,
  pub.id as publicacao_id,
  pub.estado as estado_publicacao,
  pub.publicado_em,
  case
    when p.situacao not in ('A') then 'produto_inativo'
    when p.duplicado then 'duplicado'
    when p.sincronizado_em < now() - interval '15 minutes' then 'sync_vencido'
    when pub.id is null then 'sem_publicacao'
    else 'ok'
  end as status_divergencia
from public.produtos p
left join public.publicacoes pub on pub.produto_id = p.id and pub.loja_id = p.loja_id
where p.situacao is not null;

comment on view public.divergencias_espelho
  is 'Detecta produtos com divergência entre estado ERP e publicação: inativos publicados, sync vencido, duplicados.';

-- 4) Função auxiliar: verificar se sync pode sobrescrever campo enriquecido
create or replace function public.sync_pode_sobrescrever(
  p_produto_id uuid,
  p_campo text
) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_enriquecido_em timestamptz;
  v_sincronizado_em timestamptz;
begin
  select enriquecido_em, sincronizado_em
  into v_enriquecido_em, v_sincronizado_em
  from public.produtos where id = p_produto_id;

  if v_enriquecido_em is null then
    return true;
  end if;

  -- Campos ERP sempre sobrescritos: preco, estoque, situacao, gtin (quando vem do ERP)
  if p_campo in ('preco', 'estoque', 'situacao', 'ncm', 'cest', 'peso_kg',
    'largura_cm', 'altura_cm', 'profundidade_cm', 'volumes') then
    return true;
  end if;

  -- Campos enriquecidos preservados se enriquecimento é mais recente
  return v_enriquecido_em < v_sincronizado_em;
end;
$$;

comment on function public.sync_pode_sobrescrever
  is 'Verifica se a sync do ERP pode sobrescrever um campo. Campos fiscais/comerciais sempre, campos enriquecidos só se sync é mais recente.';

-- Acesso restrito
revoke all on function public.sync_pode_sobrescrever from public, anon, authenticated;
grant execute on function public.sync_pode_sobrescrever to service_role;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop function if exists public.sync_pode_sobrescrever;
-- drop view if exists public.divergencias_espelho;
-- alter table public.produtos
--   drop column if exists enriquecimento_versao,
--   drop column if exists enriquecido_em,
--   drop column if exists mestre_id,
--   drop column if exists duplicado,
--   drop column if exists sync_hash,
--   drop column if exists sync_lote_id,
--   drop column if exists tipo_tributacao,
--   drop column if exists origem_fiscal,
--   drop column if exists cest,
--   drop column if exists ncm;
