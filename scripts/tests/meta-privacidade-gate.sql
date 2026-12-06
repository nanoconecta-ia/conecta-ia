-- META: portão de privacidade por metadados, somente leitura.
-- Execute exclusivamente no PostgreSQL descartável migrado. Não modifica ACL,
-- RLS, registros ou políticas. A reprovação exige revisão autorizada das grants
-- e consumidores existentes, não alteração automática de permissões.
begin read only;
select schemaname,tablename,rowsecurity
from pg_catalog.pg_tables
where schemaname='public' and tablename in
 ('produtos','produto_codigos','produto_aplicacoes','produto_enriquecimento','produto_imagens','produto_bula','conecta_midia_pendentes')
order by tablename;
-- Lista apenas nome de tabela/coluna e permissão efetiva, nunca os valores.
select c.table_name,c.column_name,
 has_column_privilege('anon',format('%I.%I',c.table_schema,c.table_name),c.column_name,'SELECT') as anon_select
from information_schema.columns c
where c.table_schema='public' and (
 (c.table_name='produtos' and c.column_name in ('bling_id','pai_bling_id','categoria_bling_id','campos_customizados','embalagem','preco','estoque','versao_origem'))
 or (c.table_name in ('produto_codigos','produto_aplicacoes','produto_enriquecimento','produto_imagens','produto_bula','conecta_midia_pendentes')
 and c.column_name in ('mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por','arquivo_original_path','direitos_referencia'))
)
order by c.table_name,c.column_name;
do $meta_privacidade$
declare c record; falhas text[]:='{}';
begin
 for c in
  select a.attrelid::regclass as tabela,a.attname as coluna
  from pg_attribute a join pg_class t on t.oid=a.attrelid join pg_namespace n on n.oid=t.relnamespace
  where n.nspname='public' and a.attnum>0 and not a.attisdropped
  and ((t.relname='produtos' and a.attname in ('bling_id','pai_bling_id','categoria_bling_id','campos_customizados','embalagem','versao_origem'))
   or (t.relname in ('produto_codigos','produto_aplicacoes','produto_enriquecimento','produto_imagens','produto_bula','conecta_midia_pendentes')
       and a.attname in ('mcp_tarefa_id','mcp_tentativa','mcp_agente','storage_path','criado_por','arquivo_original_path','direitos_referencia')))
 loop
  if has_column_privilege('anon',c.tabela,c.coluna,'SELECT') then
   falhas:=array_append(falhas,c.tabela::text||'.'||c.coluna);
  end if;
 end loop;
 -- Não presume autorização comercial em qualquer loja. O grant direto de
 -- preço/estoque exige prova de filtragem por modo informativo via REST.
 if has_column_privilege('anon','public.produtos','preco','SELECT') or has_column_privilege('anon','public.produtos','estoque','SELECT') then
  falhas:=array_append(falhas,'produtos: colunas comerciais acessíveis por ACL; falta comprovação de isolamento por modo informativo');
 end if;
 if has_function_privilege('anon','public.mcp_propor_reserva(uuid,text,uuid,integer,text,jsonb)','EXECUTE')
 or has_function_privilege('authenticated','public.mcp_propor_reserva(uuid,text,uuid,integer,text,jsonb)','EXECUTE') then
  falhas:=array_append(falhas,'mcp_propor_reserva: execução direta indevida');
 end if;
 if exists(select 1 from pg_tables where schemaname='public' and tablename in ('produtos','produto_codigos','produto_aplicacoes','produto_enriquecimento','produto_imagens','produto_bula','conecta_midia_pendentes') and not rowsecurity) then
  falhas:=array_append(falhas,'RLS ausente');
 end if;
 if cardinality(falhas)>0 then raise exception 'P0 privacidade: %',array_to_string(falhas,'; '); end if;
 raise notice 'ok META: portão mínimo de ACL/RLS aprovado; ainda exige testes REST e tenancy';
end $meta_privacidade$;
rollback;
