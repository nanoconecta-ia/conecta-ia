-- DOWN candidato #578/#581: apenas CI descartável. Fora do diretório migrations.
-- Não altera registros, privilégios, lease ou tentativa; recusa drift da RPC.
begin;
lock table public.enriquecimento_tarefas in share row exclusive mode;
do $meta_down$
begin
 if (select prosrc from pg_proc where oid=to_regprocedure('public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,integer,boolean)'))
 is distinct from $meta_expected$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 prazo timestamptz;
 cred_id uuid;
 usuario uuid;
 dispositivo uuid;
begin
 if p_loja is null or p_tarefa is null or p_produto is null or p_sku is null or btrim(p_sku)='' or length(p_sku)>80 or p_dono is null or p_dono !~ '^(mcp|oauth):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
  return jsonb_build_object('erro','Identificadores inválidos.');
 end if;
 -- Serializa TODAS as reservas MCP da loja, inclusive credenciais distintas.
 -- Locks de leitura preservam as travas originais de produto, pausa e identidade.
 perform pg_advisory_xact_lock(hashtextextended('mcp_executor_loja:'||p_loja::text,0));
 lock table public.produtos, public.produto_automacao, public.produto_travas in share mode;
 select * into t from public.enriquecimento_tarefas
 where loja_id=p_loja and id=p_tarefa and produto_id=p_produto for update;
 if not found or not (t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%') then
  return jsonb_build_object('erro','Tarefa específica não autorizada para MCP.');
 end if;
 if p_tentativa is not null and (t.status<>'reivindicada' or t.lease_por is distinct from p_dono or t.tentativas<>p_tentativa or t.lease_ate is null or t.lease_ate<=clock_timestamp()) then
  return jsonb_build_object('erro','Reserva inexistente, vencida ou de outra tentativa.');
 end if;
 if t.mcp_agente_autorizado is distinct from p_dono or t.mcp_autorizado_por is null or t.mcp_autorizado_em is null then
  return jsonb_build_object('erro','Tarefa não autorizada para esta credencial.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku ;
 if not found or (not (p_tentativa is not null and p_encerrar_bloqueado) and (p.situacao<>'A' or p.bling_id is null or btrim(p.bling_id::text)='')) then
  return jsonb_build_object('erro','Identidade ou situação divergente.');
 end if;
 if not (p_tentativa is not null and p_encerrar_bloqueado) and t.mcp_sku_reservado is not null and (t.mcp_sku_reservado is distinct from p.sku or t.mcp_bling_id_reservado is distinct from p.bling_id::text) then
  return jsonb_build_object('erro','Identidade do produto mudou desde a reserva.');
 end if;
 if not (p_tentativa is not null and p_encerrar_bloqueado) and (exists(select 1 from public.produto_automacao where loja_id=p_loja and produto_id=p_produto and pausado=true)
 or exists(select 1 from public.produto_travas where loja_id=p_loja and produto_id=p_produto and estado is distinct from 'liberado_propostas')) then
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
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and status='reivindicada' and (lease_ate is null or lease_ate>instante) and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Loja possui outra reserva MCP vigente; aguarde encerramento.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  prazo:=t.lease_ate;
 elsif p_tentativa is null and t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=instante+interval '30 minutes';
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1,mcp_sku_reservado=p.sku,mcp_bling_id_reservado=p.bling_id::text
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 return jsonb_build_object('ok',true,'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $meta_expected$ then
  raise exception 'Reversão #578 recusada: definição da reserva divergiu; revisão obrigatória.';
 end if;
end $meta_down$;
create or replace function public.mcp_reservar_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text,p_tentativa int default null,p_encerrar_bloqueado boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' set lock_timeout = '3s' as $$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 prazo timestamptz;
 cred_id uuid;
 usuario uuid;
 dispositivo uuid;
begin
 if p_loja is null or p_tarefa is null or p_produto is null or p_sku is null or btrim(p_sku)='' or length(p_sku)>80 or p_dono is null or p_dono !~ '^(mcp|oauth):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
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
 if p_tentativa is not null and (t.status<>'reivindicada' or t.lease_por is distinct from p_dono or t.tentativas<>p_tentativa or t.lease_ate is null or t.lease_ate<=clock_timestamp()) then
  return jsonb_build_object('erro','Reserva inexistente, vencida ou de outra tentativa.');
 end if;
 if t.mcp_agente_autorizado is distinct from p_dono or t.mcp_autorizado_por is null or t.mcp_autorizado_em is null then
  return jsonb_build_object('erro','Tarefa não autorizada para esta credencial.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku ;
 if not found or (not (p_tentativa is not null and p_encerrar_bloqueado) and (p.situacao<>'A' or p.bling_id is null or btrim(p.bling_id::text)='')) then
  return jsonb_build_object('erro','Identidade ou situação divergente.');
 end if;
 if not (p_tentativa is not null and p_encerrar_bloqueado) and t.mcp_sku_reservado is not null and (t.mcp_sku_reservado is distinct from p.sku or t.mcp_bling_id_reservado is distinct from p.bling_id::text) then
  return jsonb_build_object('erro','Identidade do produto mudou desde a reserva.');
 end if;
 if not (p_tentativa is not null and p_encerrar_bloqueado) and (exists(select 1 from public.produto_automacao where loja_id=p_loja and produto_id=p_produto and pausado=true)
 or exists(select 1 from public.produto_travas where loja_id=p_loja and produto_id=p_produto and estado is distinct from 'liberado_propostas')) then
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
 elsif p_tentativa is null and t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=instante+interval '30 minutes';
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1,mcp_sku_reservado=p.sku,mcp_bling_id_reservado=p.bling_id::text
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 return jsonb_build_object('ok',true,'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;
commit;
