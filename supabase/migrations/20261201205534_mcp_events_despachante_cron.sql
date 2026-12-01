-- Transporte MCP Events: somente quando há entrega real devida.
-- Sem dados de produto no corpo; segredo dedicado é lido do Vault em tempo de execução.
do $mig$
begin
 if exists(select 1 from pg_extension where extname='pg_cron')
    and exists(select 1 from pg_extension where extname='pg_net')
    and exists(select 1 from pg_extension where extname='supabase_vault') then
   if exists(select 1 from vault.decrypted_secrets where name='mcp_events_worker_secret' and decrypted_secret ~ '^[0-9a-fA-F]{64}$') then
     perform cron.schedule('conecta-mcp-events-despacho','* * * * *',$job$
       select net.http_post(
         url := 'https://dsfzhsrudriqkumtlqwj.supabase.co/functions/v1/conector-mcp/internal/events/dispatch',
         headers := jsonb_build_object('Content-Type','application/json','x-cron-segredo',v.decrypted_secret),
         body := '{}'::jsonb,timeout_milliseconds := 55000)
       from vault.decrypted_secrets v
       where v.name='mcp_events_worker_secret'
         and v.decrypted_secret ~ '^[0-9a-fA-F]{64}$'
         and exists(
           select 1 from public.mcp_eventos_entregas e
           where (e.estado='pendente' and e.proxima_em<=now() and e.tentativas<5)
              or (e.estado='enviando' and e.lease_ate<=now())
         );
     $job$);
   end if;
 end if;
end $mig$;
-- Reversão: select cron.unschedule('conecta-mcp-events-despacho');
