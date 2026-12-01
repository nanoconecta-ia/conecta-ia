-- Atomicidade: o evento nasce na MESMA transação da tarefa do clique, inclusive redirecionamento.
-- Alterar status (reserva/conclusão) não dispara outro evento. Sem replay anterior à assinatura.
create function public.mcp_eventos_enfileirar_entregas() returns trigger
language plpgsql security invoker set search_path='' as $$
declare instante timestamptz:=clock_timestamp();
begin
 if new.status<>'na_fila' or not (new.tipo='mcp:cadastro' or new.tipo like 'mcp:cadastro:%') then return new; end if;
 if tg_op='UPDATE' then
   if old.tipo='mcp:cadastro' or old.tipo like 'mcp:cadastro:%' then return new; end if;
 end if;
 insert into public.mcp_eventos_entregas(assinatura_id,loja_id,tarefa_id,ocorreu_em,proxima_em)
 select a.id,new.loja_id,new.id,instante,instante from public.mcp_eventos_assinaturas a
 where a.loja_id=new.loja_id and a.criada_em<=instante and a.expira_em>instante
 and public.mcp_eventos_autorizado(a.loja_id,a.usuario_id,a.credencial)
 on conflict (assinatura_id,tarefa_id) do nothing;
 return new;
end $$;
revoke all on function public.mcp_eventos_enfileirar_entregas() from public,anon,authenticated;
grant execute on function public.mcp_eventos_enfileirar_entregas() to service_role;
create trigger mcp_eventos_clique
 after insert or update of tipo on public.enriquecimento_tarefas
 for each row execute function public.mcp_eventos_enfileirar_entregas();
