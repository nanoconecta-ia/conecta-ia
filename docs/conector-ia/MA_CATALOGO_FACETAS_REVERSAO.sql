-- Reversão exclusiva da migração 20261202121614.
-- Antes de reverter, retirar o cliente que depende desta RPC. Executar
-- em transação no ambiente autorizado. Não usar CASCADE; não altera dados,
-- tabelas, políticas RLS, permissões de outras funções nem histórico de migrações.
drop function if exists public.ma_catalogo_facetas(uuid,text,text,text,uuid,uuid,integer);
drop function if exists private.ma_catalogo_logos(uuid);

-- Para reversão do seed, se e somente se tiver sido aplicado com autorização,
-- revisar e executar separadamente MA_TRIM_GO_ALIASES_REVERSAO.sql.
-- Não incluir a exclusão de dados na reversão da RPC. Tabelas de drift permanecem.
