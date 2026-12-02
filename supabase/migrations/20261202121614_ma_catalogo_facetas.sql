-- Facetas globais do catálogo administrativo: somente leitura.
-- Não cria, aprova, publica ou enfileira produtos. RLS original permanece ativa.
-- As tabelas de mídia e aliases são reconciliadas em migração posterior do mesmo PR.
-- O helper continua restrito e devolve somente projeções autorizadas da loja; se ausentes, fallback textual.
create or replace function private.ma_catalogo_logos(p_loja uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare pecas jsonb:='{}'; montadoras jsonb:='{}'; aliases jsonb:='{}';
begin
 if auth.uid() is null or not public.pode_administrar_loja(p_loja)
    or not exists(select 1 from public.lojas where id=p_loja and ativa) then
  raise exception 'catalogo_nao_autorizado' using errcode='42501';
 end if;
 if to_regclass('public.marca_identidade_publica') is not null then
  execute $q$select coalesce(jsonb_object_agg(chave,url),'{}'::jsonb) from (
    select lower(btrim(m.nome)) chave,min(i.logo_png_url) url
    from public.marcas m join public.marca_identidade_publica i on i.marca_id=m.id and i.loja_id=m.loja_id
    where m.loja_id=$1 and m.tipo='peca' and m.status='aprovado'
      and i.status='aprovado' and i.logo_png_url like 'https://%'
      and nullif(btrim(i.logo_direitos),'') is not null and nullif(btrim(i.logo_fonte),'') is not null
    group by lower(btrim(m.nome)) having count(distinct m.id)=1 and count(distinct i.logo_png_url)=1
  ) s$q$ into pecas using p_loja;
 end if;
 if to_regclass('public.veiculo_midias') is not null then
  execute $q$select coalesce(jsonb_object_agg(chave,url),'{}'::jsonb) from (
    select lower(btrim(m.nome)) chave,min(v.logo_png_url) url
    from public.veiculo_midias v join public.montadoras m on m.id=v.montadora_id
    where v.loja_id=$1 and v.status='aprovado' and v.logo_aprovado and v.logo_png_url like 'https://%'
      and nullif(btrim(v.logo_fonte),'') is not null and nullif(btrim(v.logo_direito_uso),'') is not null
    group by lower(btrim(m.nome)) having count(distinct m.id)=1 and count(distinct v.logo_png_url)=1
  ) s$q$ into montadoras using p_loja;
 end if;
 if to_regclass('public.marca_aliases') is not null then
  execute $q$select coalesce(jsonb_object_agg(a.nome_normalizado,jsonb_build_object('id',m.id,'nome',m.nome)),'{}'::jsonb)
    from public.marca_aliases a join public.marcas m on m.id=a.marca_id and m.loja_id=a.loja_id
    where a.loja_id=$1 and a.estado='aprovado' and m.tipo='peca' and m.status in ('aprovado','a_confirmar')
      and a.nome_normalizado=lower(btrim(a.nome_alias))$q$ into aliases using p_loja;
 end if;
 return jsonb_build_object('pecas',pecas,'montadoras',montadoras,'aliases',aliases);
end $$;
revoke all on function private.ma_catalogo_logos(uuid) from public,anon,authenticated,service_role;
grant execute on function private.ma_catalogo_logos(uuid) to authenticated;

create or replace function public.ma_catalogo_facetas(
 p_loja uuid,p_busca text default '',p_modo text default 'texto',
 p_marca text default null,p_montadora uuid default null,p_categoria uuid default null,p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare perfil text; termo text; logos jsonb; resultado jsonb;
begin
 if auth.uid() is null or not public.pode_administrar_loja(p_loja) then
  raise exception 'catalogo_nao_autorizado' using errcode='42501';
 end if;
 select perfil_ramo into perfil from public.lojas where id=p_loja and ativa;
 if not found then raise exception 'catalogo_nao_autorizado' using errcode='42501';end if;
 if p_modo is null or p_modo not in ('texto','oem') or p_offset is null or p_offset<0 or p_offset>1000000
    or length(coalesce(p_busca,''))>80 or length(coalesce(p_marca,''))>200 then
  raise exception 'filtro_invalido' using errcode='22023';
 end if;
 -- Sem curingas nem operadores fornecidos pelo usuário.
 termo:=btrim(regexp_replace(coalesce(p_busca,''),'[^[:alnum:] ./-]+',' ','g'));
 logos:=private.ma_catalogo_logos(p_loja);
 with recursive
 nos as materialized(select id,pai_id,nome,slug from public.taxonomia_nos where perfil_ramo=perfil),
 arvore(filho,ancestral) as (
  select id,id from nos
  union
  select a.filho,n.pai_id from arvore a join nos n on n.id=a.ancestral join nos pai on pai.id=n.pai_id
 ),
 base as materialized(
  -- Somente alias aprovado e vinculado à mesma loja resolve para a marca mestre.
  -- Sem alias, preserve a grafia exata (inclusive caixa); não agrupe TRIMIGO.
  -- Namespaces distintos impedem colisão entre nome do ERP e UUID canônico.
  select p.id,p.nome,
    case when a.valor->>'id' is not null then 'marca:'||(a.valor->>'id')
         when nullif(btrim(p.marca),'') is not null then 'erp:'||btrim(p.marca) end marca_chave,
    coalesce(a.valor->>'nome',btrim(p.marca)) marca_nome,p.taxonomia_no_id
  from public.produtos p
  cross join lateral (select logos->'aliases'->lower(btrim(p.marca)) as valor) a
  where p.loja_id=p_loja and p.situacao='A'
  and ((p_modo='texto' and (termo='' or p.sku ilike '%'||termo||'%' or p.nome ilike '%'||termo||'%' or p.marca ilike '%'||termo||'%' or p.gtin ilike '%'||termo||'%' or p.descricao ilike '%'||termo||'%' or p.descricao_curta ilike '%'||termo||'%' or p.descricao_complementar ilike '%'||termo||'%'))
    or (p_modo='oem' and termo<>'' and (
       exists(select 1 from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=p.id and c.tipo='oem' and c.valor ilike '%'||termo||'%')
       or exists(select 1 from public.produto_aplicacoes a where a.loja_id=p_loja and a.produto_id=p.id and a.codigo_oem ilike '%'||termo||'%'))))
 ),
 rel as materialized(
  select distinct b.id produto_id,m.id,m.nome from base b
  join public.produto_aplicacoes a on a.produto_id=b.id and a.loja_id=p_loja and a.status='aprovado'
  join public.marcas m on m.id=coalesce(a.montadora_origem_id,a.marca_veiculo_id) and m.loja_id=p_loja and m.tipo='veiculo' and m.status='aprovado'
  where a.montadora_origem_id is null or a.marca_veiculo_id is null or a.montadora_origem_id=a.marca_veiculo_id
 ),
 -- Facetas disjuntivas: cada dimensão respeita a busca e os outros dois
 -- filtros, mas ignora a sua própria seleção para permitir trocar de opção.
 -- A paginação e o total aplicam TODAS as dimensões simultaneamente.
 elegibilidade as materialized(
  select b.*,(p_marca is null or b.marca_chave=p_marca) marca_ok,
    (p_montadora is null or exists(select 1 from rel r where r.produto_id=b.id and r.id=p_montadora)) montadora_ok,
    (p_categoria is null or exists(select 1 from arvore a where a.filho=b.taxonomia_no_id and a.ancestral=p_categoria)) categoria_ok
  from base b
 ),
 filtrados as materialized(
  select e.* from elegibilidade e where marca_ok and montadora_ok and categoria_ok
 ),
 marcas_f as (
  select marca_chave id,min(marca_nome) nome,count(*) total,logos->'pecas'->>lower(btrim(min(marca_nome))) logo
  from elegibilidade where montadora_ok and categoria_ok and marca_chave is not null group by marca_chave
 ),
 montadoras_f as (
  select r.id,r.nome,count(distinct r.produto_id) total,logos->'montadoras'->>lower(btrim(r.nome)) logo
  from rel r join elegibilidade e on e.id=r.produto_id where e.marca_ok and e.categoria_ok group by r.id,r.nome
 ),
 categorias_f as (
  select n.id,n.pai_id,n.nome,n.slug,count(distinct e.id) total
  from elegibilidade e join arvore a on a.filho=e.taxonomia_no_id join nos n on n.id=a.ancestral
  where e.marca_ok and e.montadora_ok group by n.id,n.pai_id,n.nome,n.slug
 ),
 pagina as (select id,nome from filtrados order by nome asc nulls last,id offset p_offset limit 100)
 select jsonb_build_object('ok',true,'total',(select count(*) from filtrados),
  'ids',coalesce((select jsonb_agg(id order by nome asc nulls last,id) from pagina),'[]'::jsonb),
  'marcas',coalesce((select jsonb_agg(to_jsonb(m) order by nome) from marcas_f m),'[]'::jsonb),
  'montadoras',coalesce((select jsonb_agg(to_jsonb(m) order by nome) from montadoras_f m),'[]'::jsonb),
  'categorias',coalesce((select jsonb_agg(to_jsonb(c) order by nome) from categorias_f c),'[]'::jsonb)) into resultado;
 return resultado;
end $$;
revoke all on function public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer) to authenticated;
