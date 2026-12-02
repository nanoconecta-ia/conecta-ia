-- Reversão exclusiva da migração 20261202121614.
-- Antes de reverter, retirar o cliente que depende desta RPC. Executar
-- em transação no ambiente autorizado. Não usar CASCADE; não altera dados,
-- tabelas, políticas RLS, permissões de outras funções nem histórico de migrações.
drop function if exists public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer);
drop function if exists private.ma_catalogo_logos(uuid);
