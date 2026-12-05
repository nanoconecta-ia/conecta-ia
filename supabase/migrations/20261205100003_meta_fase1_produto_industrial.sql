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


-- Fase 2: diagnóstico privado do espelho, sem selecionar mestre nem modificar ERP.
-- Reutiliza o vínculo direto e_esta_peca do grafo existente; equivalências são pistas.
create function public.meta_diagnostico_espelho(p_loja uuid, p_produto uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $meta_espelho$
declare
  v public.produtos%rowtype;
  v_ativos bigint;
  v_historico bigint;
  v_pecas bigint;
  v_pausado boolean;
  v_bloqueios text[] := array[]::text[];
begin
  select * into v from public.produtos where loja_id=p_loja and id=p_produto;
  if not found then
    return jsonb_build_object('encontrado',false,'escrita_liberada',false,'bloqueios',jsonb_build_array('produto_ausente_na_loja'));
  end if;
  if v.situacao::text is distinct from 'A' then
    v_bloqueios := array_append(v_bloqueios,'produto_nao_ativo');
  end if;
  if coalesce(btrim(v.sku),'')='' or coalesce(btrim(v.bling_id::text),'')='' then
    v_bloqueios := array_append(v_bloqueios,'identidade_incompleta');
  end if;
  select count(*) filter (where p.situacao::text='A'), count(*) filter (where p.id<>v.id)
    into v_ativos,v_historico from public.produtos p
    where p.loja_id=p_loja and upper(btrim(p.sku))=upper(btrim(v.sku));
  if v_ativos<>1 then v_bloqueios := array_append(v_bloqueios,'sku_ativo_ambiguo_ou_ausente'); end if;
  if v_historico>0 then v_bloqueios := array_append(v_bloqueios,'historico_requer_revisao_documental'); end if;
  select exists(select 1 from public.produto_automacao a where a.loja_id=p_loja and a.produto_id=p_produto and a.pausado) into v_pausado;
  if v_pausado then v_bloqueios := array_append(v_bloqueios,'automacao_pausada'); end if;
  select count(distinct pp.peca_id) into v_pecas
    from public.produto_pecas_ref pp join public.pecas_ref pr on pr.id=pp.peca_id
    where pp.loja_id=p_loja and pp.produto_id=p_produto and pp.status='aprovado'
      and pp.relacao='e_esta_peca' and pr.status='aprovado';
  if v_pecas=0 then v_bloqueios := array_append(v_bloqueios,'identidade_tecnica_direta_pendente'); end if;
  if v_pecas>1 then v_bloqueios := array_append(v_bloqueios,'multiplos_vinculos_revisar_composicao'); end if;
  return jsonb_build_object('encontrado',true,'produto_id',v.id,'sku',v.sku,
    'situacao',v.situacao,'ativos_sku',v_ativos,'historicos_sku',v_historico,
    'vinculos_diretos_aprovados',v_pecas,'automacao_pausada',v_pausado,
    'bloqueios',to_jsonb(v_bloqueios),'escrita_liberada',false,
    'escopo','somente_espelho_local_sem_confirmacao_bling_nf_ou_porteiro');
end $meta_espelho$;
revoke all on function public.meta_diagnostico_espelho(uuid,uuid) from public, anon, authenticated;
grant execute on function public.meta_diagnostico_espelho(uuid,uuid) to service_role;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop function if exists public.meta_diagnostico_espelho(uuid,uuid);
-- drop policy if exists produto_loja_ind_ver on public.produto_loja_industrial;
-- drop table if exists public.produto_loja_industrial;
-- drop policy if exists produto_industrial_publico on public.produto_industrial;
-- drop policy if exists produto_industrial_ver on public.produto_industrial;
-- drop table if exists public.produto_industrial;
