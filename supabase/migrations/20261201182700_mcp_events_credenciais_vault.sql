-- Segredos dedicados; valores aleatórios nunca saem no resultado da migração.
do $$
begin
 if to_regclass('vault.secrets') is null then return; end if;
 if not exists(select 1 from vault.secrets where name='mcp_events_aes_key') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'base64'),'mcp_events_aes_key','Cifra exclusiva das assinaturas MCP Events');
 end if;
 if not exists(select 1 from vault.secrets where name='mcp_events_worker_secret') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'mcp_events_worker_secret','Autenticação exclusiva do despachante MCP Events');
 end if;
end $$;
-- Invoker: não amplia o acesso ao Vault. O service_role já possui leitura autorizada.
create function public.mcp_eventos_credenciais() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare a text; w text;
begin
 if to_regclass('vault.decrypted_secrets') is null then return null; end if;
 select decrypted_secret into strict a from vault.decrypted_secrets where name='mcp_events_aes_key';
 select decrypted_secret into strict w from vault.decrypted_secrets where name='mcp_events_worker_secret';
 return jsonb_build_object('aes',a,'worker',w);
exception when no_data_found or too_many_rows then return null;
end $$;
revoke all on function public.mcp_eventos_credenciais() from public,anon,authenticated;
grant execute on function public.mcp_eventos_credenciais() to service_role;
