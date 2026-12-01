-- CANDIDATO NÃO APLICADO. Gerar migration oficial via Supabase CLI e testar em banco isolado.
-- Uma outbox de transporte, NÃO uma nova fila de enriquecimento.
-- Nenhuma função SECURITY DEFINER; somente service_role acessa as tabelas/RPC.
begin;
create table public.mcp_eventos_assinaturas (
 id text primary key check (id ~ '^sub_[0-9a-f]{64}$'),
 loja_id uuid not null references public.lojas(id) on delete cascade,
 usuario_id uuid not null,
 credencial text not null check (credencial ~ '^(mcp|oauth):[0-9a-fA-F-]{36}$'),
 revisao uuid not null,
 cifrado text not null check (length(cifrado) between 48 and 16384),
 criada_em timestamptz not null,
 expira_em timestamptz not null check (expira_em > criada_em),
 unique (id,loja_id),
 -- Piloto: uma assinatura por credencial. Trocar URL exige unsubscribe anterior.
 unique (loja_id,usuario_id,credencial)
);
alter table public.mcp_eventos_assinaturas enable row level security;
revoke all on public.mcp_eventos_assinaturas from public,anon,authenticated;
grant select,insert,update,delete on public.mcp_eventos_assinaturas to service_role;
create table public.mcp_eventos_entregas (
 id uuid primary key default gen_random_uuid(),
 assinatura_id text not null,
 loja_id uuid not null,
 tarefa_id uuid not null references public.enriquecimento_tarefas(id) on delete cascade,
 ocorreu_em timestamptz not null,
 estado text not null default 'pendente' check (estado in ('pendente','enviando','recebido','encerrado','falhou')),
 tentativas int not null default 0 check (tentativas between 0 and 5),
 proxima_em timestamptz not null default now(),
 lease_ate timestamptz,
 lease_por uuid,
 atualizado_em timestamptz not null default now(),
 foreign key (assinatura_id,loja_id) references public.mcp_eventos_assinaturas(id,loja_id) on delete cascade,
 unique (assinatura_id,tarefa_id)
);
create index on public.mcp_eventos_entregas(estado,proxima_em,lease_ate);
alter table public.mcp_eventos_entregas enable row level security;
revoke all on public.mcp_eventos_entregas from public,anon,authenticated;
grant select,insert,update,delete on public.mcp_eventos_entregas to service_role;

-- Revalidação da credencial autenticada e do papel de lojista. Não lê nem devolve hashes.
create function public.mcp_eventos_autorizado(p_loja uuid,p_usuario uuid,p_credencial text)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.lojas l join public.usuarios_loja u on u.loja_id=l.id
   where l.id=p_loja and l.ativa and u.user_id=p_usuario and u.papel='lojista')
 and (
   exists(select 1 from public.loja_mcp_chaves k where p_credencial='mcp:'||k.id::text
    and k.loja_id=p_loja and k.criada_por=p_usuario and k.revogada_em is null and k.expira_em>now()
    and k.escopos @> array['leitura','propor']::text[])
   or exists(select 1 from public.pair_sessoes s join public.pair_dispositivos d on d.id=s.dispositivo_id
    where p_credencial='oauth:'||s.id::text and s.loja_id=p_loja and s.usuario_id=p_usuario
    and d.loja_id=p_loja and d.revogado_em is null and s.revogado_em is null
    and s.expira_em>now() and s.limite_ate>now()
    and s.recurso='conector-mcp' and s.oauth_cliente_hash is not null
    and s.escopos @> array['mcp:leitura','mcp:propor']::text[])
 );
$$;
revoke all on function public.mcp_eventos_autorizado(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mcp_eventos_autorizado(uuid,uuid,text) to service_role;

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
commit;
-- NÃO executar antes de gerar migration, revisar privilégios reais e testar concorrência/revogação.
