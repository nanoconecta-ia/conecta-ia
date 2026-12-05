-- #576: migration candidata. Não implantar isoladamente.
-- O índice por (loja_id, bling_id) permanece. Sem mutação de registros ou publicação.
begin;
set local lock_timeout = '5s';
lock table public.produtos in share row exclusive mode;
do $$
begin
 if not exists(select 1 from pg_indexes where schemaname='public' and tablename='produtos' and indexname='produtos_loja_sku'
   and indexdef='CREATE UNIQUE INDEX produtos_loja_sku ON public.produtos USING btree (loja_id, sku) WHERE (sku IS NOT NULL)') then
   raise exception 'Índice de origem divergente: interromper';
 end if;
 if exists(select 1 from public.produtos where situacao='A' and nullif(btrim(sku),'') is not null group by loja_id,upper(btrim(sku)) having count(*)>1) then
   raise exception 'SKU ativo conflitante: revisão humana obrigatória';
 end if;
end $$;
create unique index produtos_loja_sku_ativo_uk on public.produtos (loja_id,upper(btrim(sku)))
 where situacao='A' and nullif(btrim(sku),'') is not null;
drop index public.produtos_loja_sku;
commit;
