-- Reserva dirigida pelo gateway autenticado; não modifica ERP nem aprova propostas.
create function public.mcp_reservar_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 prazo timestamptz;
begin
 if p_loja is null or p_tarefa is null or p_produto is null or p_sku is null or btrim(p_sku)='' or length(p_sku)>80 or p_dono is null or p_dono !~ '^(mcp|oauth):[0-9a-fA-F-]{36}$' then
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
