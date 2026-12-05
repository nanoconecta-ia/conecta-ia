-- Executar somente em manutenção autorizada. Não apagar nem renomear registros.
-- Se já existirem SKUs históricos repetidos, aborta integralmente.
begin;
set local lock_timeout = '5s';
lock table public.produtos in share row exclusive mode;
do $$ begin
 if to_regclass('public.produtos_loja_sku_ativo_uk') is null or to_regclass('public.produtos_loja_sku') is not null then raise exception 'Estado de índice divergente'; end if;
 if exists(select 1 from public.produtos where sku is not null group by loja_id,sku having count(*)>1) then raise exception 'Histórico repetido: reversão bloqueada, preservar todos os IDs'; end if;
end $$;
create unique index produtos_loja_sku on public.produtos (loja_id,sku) where sku is not null;
drop index public.produtos_loja_sku_ativo_uk;
commit;
