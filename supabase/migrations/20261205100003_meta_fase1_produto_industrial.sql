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


-- Fase 3: matriz privada de aplicações documentadas, por produto físico.
-- BR exige versão BR e mercado da aplicação BR ou não explicitado; conflito fica à revisão.
-- Motor isolado não é prova de versão, e nenhum intercâmbio propaga aplicações.
create function public.meta_matriz_aplicacoes(p_loja uuid, p_produto uuid)
returns jsonb language sql stable security invoker set search_path = '' as $meta_matriz$
  with alvo as (
    select id, taxonomia_no_id from public.produtos
    where loja_id=p_loja and id=p_produto
  ), diretas as (
    select distinct pp.peca_id
    from alvo p join public.produto_pecas_ref pp on pp.produto_id=p.id and pp.loja_id=p_loja
    join public.pecas_ref pr on pr.id=pp.peca_id
    where pp.relacao='e_esta_peca' and pp.status='aprovado' and pr.status='aprovado'
  ), linhas as (
    select a.id, a.peca_id, a.versao_id, a.motor_id,
      case when a.status<>'aprovado' or a.versao_id is null then 'revisao'
           when a.motor_id is not null and (mt.status is distinct from 'aprovado' or not exists (
             select 1 from public.versao_motor vm where vm.versao_id=a.versao_id and vm.motor_id=a.motor_id and vm.status='aprovado'
               and (a.periodo_inicio is null or vm.periodo_inicio is null or a.periodo_inicio>=vm.periodo_inicio)
               and (a.periodo_fim is null or vm.periodo_fim is null or a.periodo_fim<=vm.periodo_fim)
           )) then 'revisao'
           when a.mercado is not null and upper(btrim(a.mercado))<>upper(btrim(v.mercado)) then 'revisao'
           when upper(btrim(v.mercado))='BR' then 'brasil'
           else 'internacional' end as grupo,
      jsonb_build_object('aplicacao_id',a.id,'peca_id',a.peca_id,'versao_id',a.versao_id,
        'montadora',m.nome,'modelo',mo.nome,'geracao',g.ordem,'versao',v.nome_comercial,
        'mercado_versao',v.mercado,'mercado_aplicacao',a.mercado,
        'motor',mt.codigo,'motor_variante',mt.variante,'cilindrada_cc',mt.cilindrada_cc,
        'combustivel',mt.combustivel,'injecao',mt.sistema_injecao,'emissoes',mt.sistema_emissoes,
        'ano_inicio_catalogo',a.periodo_inicio,'ano_fim_catalogo',a.periodo_fim,
        'status',a.status,'fonte_id',a.fonte_id,'confianca',a.confianca) as item
    from diretas d join public.pecas_aplicacoes_tecnicas a on a.peca_id=d.peca_id
    left join public.versoes v on v.id=a.versao_id
    left join public.geracoes g on g.id=v.geracao_id
    left join public.modelos mo on mo.id=g.modelo_id
    left join public.montadoras m on m.id=mo.montadora_id
    left join public.motores mt on mt.id=a.motor_id
  )
  select jsonb_build_object('encontrado',exists(select 1 from alvo),
    'categoria_id',(select taxonomia_no_id from alvo),
    'brasil',coalesce((select jsonb_agg(item order by id) from linhas where grupo='brasil'),'[]'::jsonb),
    'internacional',coalesce((select jsonb_agg(item order by id) from linhas where grupo='internacional'),'[]'::jsonb),
    'revisao',coalesce((select jsonb_agg(item order by id) from linhas where grupo='revisao'),'[]'::jsonb),
    'escrita_liberada',false,'publicacao_liberada',false,
    'escopo','diagnostico_privado_sem_propagacao_de_equivalencias')
$meta_matriz$;
revoke all on function public.meta_matriz_aplicacoes(uuid,uuid) from public, anon, authenticated;
grant execute on function public.meta_matriz_aplicacoes(uuid,uuid) to service_role;

-- =============================================================================
-- DOWN
-- =============================================================================
-- drop function if exists public.meta_matriz_aplicacoes(uuid,uuid);
-- drop function if exists public.meta_diagnostico_espelho(uuid,uuid);
-- drop policy if exists produto_loja_ind_ver on public.produto_loja_industrial;
-- drop table if exists public.produto_loja_industrial;
-- drop policy if exists produto_industrial_publico on public.produto_industrial;
-- drop policy if exists produto_industrial_ver on public.produto_industrial;
-- drop table if exists public.produto_industrial;
