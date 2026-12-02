-- Reserva dirigida pelo gateway autenticado; não modifica ERP nem aprova propostas.
alter table public.enriquecimento_tarefas
 add column mcp_agente_autorizado text,
 add column mcp_autorizado_por uuid,
 add column mcp_autorizado_em timestamptz,
 add constraint mcp_autorizacao_completa check (
 (mcp_agente_autorizado is null and mcp_autorizado_por is null and mcp_autorizado_em is null)
 or (mcp_agente_autorizado is not null and mcp_autorizado_por is not null and mcp_autorizado_em is not null
 and mcp_agente_autorizado ~ '^(mcp|oauth):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 prazo timestamptz;
 cred_id uuid;
 usuario uuid;
 dispositivo uuid;
begin
 if p_loja is null or p_tarefa is null or p_produto is null or p_sku is null or btrim(p_sku)='' or length(p_sku)>80 or p_dono is null or p_dono !~ '^(mcp|oauth):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12} then
  return jsonb_build_object('erro','Identificadores inválidos.');
 end if;
 -- Serializa reservas por credencial; locks de leitura impedem inclusive inserções
 -- concorrentes de pausa/trava inexistente até o commit. Não usar SKIP LOCKED.
 perform pg_advisory_xact_lock(hashtextextended(p_loja::text||':'||p_dono,0));
 lock table public.produtos, public.produto_automacao, public.produto_travas in share mode;
 select * into t from public.enriquecimento_tarefas
 where loja_id=p_loja and id=p_tarefa and produto_id=p_produto for update;
 if not found or not (t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%') then
  return jsonb_build_object('erro','Tarefa específica não autorizada para MCP.');
 end if;
 if t.mcp_agente_autorizado is distinct from p_dono or t.mcp_autorizado_por is null or t.mcp_autorizado_em is null then
  return jsonb_build_object('erro','Tarefa não autorizada para esta credencial.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku and situacao='A' and bling_id is not null;
 if not found or btrim(p.bling_id::text)='' then
  return jsonb_build_object('erro','Identidade ou situação divergente.');
 end if;
 if exists(select 1 from public.produto_automacao where loja_id=p_loja and produto_id=p_produto and pausado=true)
 or exists(select 1 from public.produto_travas where loja_id=p_loja and produto_id=p_produto and estado is distinct from 'liberado_propostas') then
  return jsonb_build_object('erro','Produto pausado ou travado pelo Porteiro.');
 end if;
 -- Revalidação no mesmo commit da reserva. FOR SHARE impede revogação/alteração
 -- concorrente das linhas existentes até finalizar; não recebe token nem hash.
 cred_id:=split_part(p_dono,':',2)::uuid;
 perform 1 from public.lojas where id=p_loja and ativa for share;
 if not found then return jsonb_build_object('erro','Loja indisponível.'); end if;
 if split_part(p_dono,':',1)='mcp' then
  select criada_por into usuario from public.loja_mcp_chaves
   where id=cred_id and loja_id=p_loja and revogada_em is null
     and expira_em>clock_timestamp() and 'propor'=any(escopos) for share;
  if not found then return jsonb_build_object('erro','Credencial MCP inválida ou revogada.'); end if;
 else
  select usuario_id,dispositivo_id into usuario,dispositivo from public.pair_sessoes
   where id=cred_id and loja_id=p_loja and recurso='conector-mcp'
     and oauth_cliente_hash is not null and revogado_em is null
     and expira_em>clock_timestamp() and limite_ate>clock_timestamp()
     and 'mcp:propor'=any(escopos) for share;
  if not found then return jsonb_build_object('erro','Sessão OAuth inválida ou revogada.'); end if;
  perform 1 from public.pair_dispositivos where id=dispositivo and loja_id=p_loja and revogado_em is null for share;
  if not found then return jsonb_build_object('erro','Dispositivo revogado.'); end if;
 end if;
 perform 1 from public.usuarios_loja where loja_id=p_loja and user_id=usuario and papel='lojista' for share;
 if not found then return jsonb_build_object('erro','Autorização do lojista revogada.'); end if;
 perform 1 from public.usuarios_loja where loja_id=p_loja and user_id=t.mcp_autorizado_por and papel='lojista' for share;
 if not found then return jsonb_build_object('erro','Consentimento da tarefa não está vigente.'); end if;
 instante:=clock_timestamp();
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and lease_por=p_dono and status='reivindicada' and lease_ate>instante and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Credencial possui outra reserva vigente.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  prazo:=t.lease_ate;
 elsif t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=instante+interval '30 minutes';
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 return jsonb_build_object('ok',true,'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;
revoke all on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) to service_role;
 then
  return jsonb_build_object('erro','Identificadores inválidos.');
 end if;
 -- Serializa reservas por credencial; locks de leitura impedem inclusive inserções
 -- concorrentes de pausa/trava inexistente até o commit. Não usar SKIP LOCKED.
 perform pg_advisory_xact_lock(hashtextextended(p_loja::text||':'||p_dono,0));
 lock table public.produtos, public.produto_automacao, public.produto_travas in share mode;
 select * into t from public.enriquecimento_tarefas
 where loja_id=p_loja and id=p_tarefa and produto_id=p_produto for update;
 if not found or not (t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%') then
  return jsonb_build_object('erro','Tarefa específica não autorizada para MCP.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku and situacao='A' and bling_id is not null;
 if not found or btrim(p.bling_id::text)='' then
  return jsonb_build_object('erro','Identidade ou situação divergente.');
 end if;
 if exists(select 1 from public.produto_automacao where loja_id=p_loja and produto_id=p_produto and pausado=true)
 or exists(select 1 from public.produto_travas where loja_id=p_loja and produto_id=p_produto and estado is distinct from 'liberado_propostas') then
  return jsonb_build_object('erro','Produto pausado ou travado pelo Porteiro.');
 end if;
 instante:=clock_timestamp();
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and lease_por=p_dono and status='reivindicada' and lease_ate>instante and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Credencial possui outra reserva vigente.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  prazo:=t.lease_ate;
 elsif t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=instante+interval '30 minutes';
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 return jsonb_build_object('ok',true,'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;
revoke all on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) to service_role;
)
 );
create function public.mcp_reservar_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 prazo timestamptz;
 cred_id uuid;
 usuario uuid;
 dispositivo uuid;
begin
 if p_loja is null or p_tarefa is null or p_produto is null or p_sku is null or btrim(p_sku)='' or length(p_sku)>80 or p_dono is null or p_dono !~ '^(mcp|oauth):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12} then
  return jsonb_build_object('erro','Identificadores inválidos.');
 end if;
 -- Serializa reservas por credencial; locks de leitura impedem inclusive inserções
 -- concorrentes de pausa/trava inexistente até o commit. Não usar SKIP LOCKED.
 perform pg_advisory_xact_lock(hashtextextended(p_loja::text||':'||p_dono,0));
 lock table public.produtos, public.produto_automacao, public.produto_travas in share mode;
 select * into t from public.enriquecimento_tarefas
 where loja_id=p_loja and id=p_tarefa and produto_id=p_produto for update;
 if not found or not (t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%') then
  return jsonb_build_object('erro','Tarefa específica não autorizada para MCP.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku and situacao='A' and bling_id is not null;
 if not found or btrim(p.bling_id::text)='' then
  return jsonb_build_object('erro','Identidade ou situação divergente.');
 end if;
 if exists(select 1 from public.produto_automacao where loja_id=p_loja and produto_id=p_produto and pausado=true)
 or exists(select 1 from public.produto_travas where loja_id=p_loja and produto_id=p_produto and estado is distinct from 'liberado_propostas') then
  return jsonb_build_object('erro','Produto pausado ou travado pelo Porteiro.');
 end if;
 -- Revalidação no mesmo commit da reserva. FOR SHARE impede revogação/alteração
 -- concorrente das linhas existentes até finalizar; não recebe token nem hash.
 cred_id:=split_part(p_dono,':',2)::uuid;
 perform 1 from public.lojas where id=p_loja and ativa for share;
 if not found then return jsonb_build_object('erro','Loja indisponível.'); end if;
 if split_part(p_dono,':',1)='mcp' then
  select criada_por into usuario from public.loja_mcp_chaves
   where id=cred_id and loja_id=p_loja and revogada_em is null
     and expira_em>clock_timestamp() and 'propor'=any(escopos) for share;
  if not found then return jsonb_build_object('erro','Credencial MCP inválida ou revogada.'); end if;
 else
  select usuario_id,dispositivo_id into usuario,dispositivo from public.pair_sessoes
   where id=cred_id and loja_id=p_loja and recurso='conector-mcp'
     and oauth_cliente_hash is not null and revogado_em is null
     and expira_em>clock_timestamp() and limite_ate>clock_timestamp()
     and 'mcp:propor'=any(escopos) for share;
  if not found then return jsonb_build_object('erro','Sessão OAuth inválida ou revogada.'); end if;
  perform 1 from public.pair_dispositivos where id=dispositivo and loja_id=p_loja and revogado_em is null for share;
  if not found then return jsonb_build_object('erro','Dispositivo revogado.'); end if;
 end if;
 perform 1 from public.usuarios_loja where loja_id=p_loja and user_id=usuario and papel='lojista' for share;
 if not found then return jsonb_build_object('erro','Autorização do lojista revogada.'); end if;
 instante:=clock_timestamp();
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and lease_por=p_dono and status='reivindicada' and lease_ate>instante and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Credencial possui outra reserva vigente.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  prazo:=t.lease_ate;
 elsif t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=instante+interval '30 minutes';
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 return jsonb_build_object('ok',true,'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;
revoke all on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) to service_role;
 then
  return jsonb_build_object('erro','Identificadores inválidos.');
 end if;
 -- Serializa reservas por credencial; locks de leitura impedem inclusive inserções
 -- concorrentes de pausa/trava inexistente até o commit. Não usar SKIP LOCKED.
 perform pg_advisory_xact_lock(hashtextextended(p_loja::text||':'||p_dono,0));
 lock table public.produtos, public.produto_automacao, public.produto_travas in share mode;
 select * into t from public.enriquecimento_tarefas
 where loja_id=p_loja and id=p_tarefa and produto_id=p_produto for update;
 if not found or not (t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%') then
  return jsonb_build_object('erro','Tarefa específica não autorizada para MCP.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku and situacao='A' and bling_id is not null;
 if not found or btrim(p.bling_id::text)='' then
  return jsonb_build_object('erro','Identidade ou situação divergente.');
 end if;
 if exists(select 1 from public.produto_automacao where loja_id=p_loja and produto_id=p_produto and pausado=true)
 or exists(select 1 from public.produto_travas where loja_id=p_loja and produto_id=p_produto and estado is distinct from 'liberado_propostas') then
  return jsonb_build_object('erro','Produto pausado ou travado pelo Porteiro.');
 end if;
 instante:=clock_timestamp();
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and lease_por=p_dono and status='reivindicada' and lease_ate>instante and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Credencial possui outra reserva vigente.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  prazo:=t.lease_ate;
 elsif t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=instante+interval '30 minutes';
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 return jsonb_build_object('ok',true,'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;
revoke all on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text) to service_role;

-- O painel recebe somente identificadores públicos e nomes, nunca hashes/tokens.
create function public.mcp_agentes_enriquecimento(p_loja uuid)
returns table(agente text,nome text) language sql stable security definer set search_path='' as $$
 select 'mcp:'||k.id::text,k.nome from public.loja_mcp_chaves k
 join public.lojas l on l.id=k.loja_id and l.ativa
 where k.loja_id=p_loja and private.administra_loja(p_loja,auth.uid())
 and private.administra_loja(p_loja,k.criada_por) and k.revogada_em is null and k.expira_em>now() and 'propor'=any(k.escopos)
 union all
 select 'oauth:'||s.id::text,d.nome from public.pair_sessoes s
 join public.pair_dispositivos d on d.id=s.dispositivo_id and d.loja_id=s.loja_id
 join public.lojas l on l.id=s.loja_id and l.ativa
 where s.loja_id=p_loja and private.administra_loja(p_loja,auth.uid())
 and private.administra_loja(p_loja,s.usuario_id) and s.recurso='conector-mcp'
 and s.oauth_cliente_hash is not null and s.revogado_em is null and d.revogado_em is null
 and s.expira_em>now() and s.limite_ate>now() and 'mcp:propor'=any(s.escopos);
$$;
revoke all on function public.mcp_agentes_enriquecimento(uuid) from public,anon,authenticated;
grant execute on function public.mcp_agentes_enriquecimento(uuid) to authenticated;
