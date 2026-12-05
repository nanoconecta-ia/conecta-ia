-- MINUTA #576: exclusivamente CI descartável. Não é migration.
-- Executar dentro de uma transação; rollback integral em caso de falha.
-- Confirma o índice antigo realmente observado no projeto antes de substituí-lo.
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
-- Criar a nova proteção antes de retirar a antiga. Identidade por loja + ID permanece única.
create unique index produtos_loja_sku_ativo_uk on public.produtos (loja_id,upper(btrim(sku)))
 where situacao='A' and nullif(btrim(sku),'') is not null;
drop index public.produtos_loja_sku;
-- Reversão pós-implantação NÃO é automática se históricos repetidos já existirem.
-- Nesse caso reconstruir o índice antigo falharia: preservar registros e exigir plano de reversão.
