-- Reserva dirigida pelo gateway autenticado; não modifica ERP nem aprova propostas.
alter table public.enriquecimento_tarefas
 add column mcp_agente_autorizado text,
 add column mcp_autorizado_por uuid,
 add column mcp_autorizado_em timestamptz,
 add column mcp_sku_reservado text,
 add column mcp_bling_id_reservado text,
 add constraint mcp_autorizacao_completa check (
 (mcp_agente_autorizado is null and mcp_autorizado_por is null and mcp_autorizado_em is null)
 or (mcp_agente_autorizado is not null and mcp_autorizado_por is not null and mcp_autorizado_em is not null
 and mcp_agente_autorizado ~ '^(mcp|oauth):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
 );
create function public.mcp_reservar_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text,p_tentativa int default null,p_encerrar_bloqueado boolean default false)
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
revoke all on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,int,boolean) from public, anon, authenticated;
grant execute on function public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,int,boolean) to service_role;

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

-- Atribuição da evidência na mesma transação da proposta. Atualização por outro
-- fluxo invalida a atribuição anterior; proposta sem reserva não conclui tarefa.
do $$
declare tab text;
begin
 foreach tab in array array['produto_enriquecimento','produto_codigos','produto_aplicacoes'] loop
  execute format('alter table public.%I add column mcp_tarefa_id uuid, add column mcp_tentativa int, add column mcp_agente text',tab);
 end loop;
end $$;
create function private.mcp_atribuir_proposta() returns trigger
language plpgsql set search_path='' as $$
declare ctx jsonb := nullif(current_setting('conecta.mcp_proposta',true),'')::jsonb;
begin
 new.mcp_tarefa_id:=null; new.mcp_tentativa:=null; new.mcp_agente:=null;
 if ctx is not null and new.status='a_confirmar' and new.loja_id::text=ctx->>'loja'
    and new.produto_id::text=ctx->>'produto' and nullif(btrim(new.fonte),'') is not null then
  new.mcp_tarefa_id:=(ctx->>'tarefa')::uuid;
  new.mcp_tentativa:=(ctx->>'tentativa')::int;
  new.mcp_agente:=ctx->>'agente';
 end if;
 return new;
end $$;
create function private.mcp_contar_proposta() returns trigger language plpgsql set search_path='' as $$
begin
 if new.mcp_tarefa_id is not null and nullif(current_setting('conecta.mcp_proposta',true),'') is not null then
  perform set_config('conecta.mcp_gravacoes',(coalesce(nullif(current_setting('conecta.mcp_gravacoes',true),''),'0')::int+1)::text,true);
 end if;
 return new;
end $$;
do $$ declare tab text; begin
 foreach tab in array array['produto_enriquecimento','produto_codigos','produto_aplicacoes'] loop
  execute format('create trigger %I before insert or update on public.%I for each row execute function private.mcp_atribuir_proposta()',tab||'_mcp_atribuicao',tab);
  execute format('create trigger %I after insert or update on public.%I for each row execute function private.mcp_contar_proposta()',tab||'_mcp_contagem',tab);
 end loop;
end $$;

-- Reutiliza as três RPCs existentes (validação semântica continua no handler).
-- Apenas o gateway com service_role fornece a credencial autenticada.
create function public.mcp_propor_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_operacao text,p_args jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int;
begin
 produto:=(p_args->>'p_produto')::uuid;
 if produto is null or p_dono is null or p_args->>'p_loja' is distinct from p_loja::text then
  return jsonb_build_object('erro','Identidade da proposta inválida.');
 end if;
 if p_tarefa is null and p_tentativa is null then
  -- Propostas avulsas continuam poss?veis, mas n?o servem como evid?ncia de uma tarefa.
  if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and produto_id=produto and status in ('na_fila','reivindicada') and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
   return jsonb_build_object('erro','Produto com tarefa MCP aberta. Informe tarefa_id e tentativa.');
  end if;
 elsif p_tarefa is null or p_tentativa is null then
  return jsonb_build_object('erro','Informe tarefa_id e tentativa da reserva.');
 else
 select sku into sku_atual from public.produtos where loja_id=p_loja and id=produto;
 reserva:=public.mcp_reservar_tarefa_individual(p_loja,p_dono,p_tarefa,produto,sku_atual,p_tentativa,false);
 if reserva->>'ok' is distinct from 'true' then return reserva; end if;
 perform set_config('conecta.mcp_proposta',jsonb_build_object('loja',p_loja,'produto',produto,'tarefa',p_tarefa,'tentativa',p_tentativa,'agente',p_dono)::text,true);
 end if;
 perform set_config('conecta.mcp_gravacoes','0',true);
 case p_operacao
 when 'enriquecimento_propor' then
  perform public.enriquecimento_propor(p_loja,produto,p_args->>'p_campo',(p_args->>'p_valor')::jsonb,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'codigo_propor' then
  perform public.codigo_propor(p_loja,produto,p_args->>'p_tipo',p_args->>'p_valor',p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'aplicacao_propor' then
  perform public.aplicacao_propor(p_loja,produto,p_args->>'p_modelo',p_args->>'p_motorizacao',(p_args->>'p_ano_inicial')::int,(p_args->>'p_ano_final')::int,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 else raise exception 'Operação não autorizada' using errcode='42501';
 end case;
 n:=current_setting('conecta.mcp_gravacoes')::int;
 perform set_config('conecta.mcp_proposta','',true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 if p_tarefa is not null and n=0 then return jsonb_build_object('erro','Nenhuma proposta nova persistida.'); end if;
 return jsonb_build_object('ok',true,'gravadas',n);
end $$;
revoke all on function public.mcp_propor_reserva(uuid,text,uuid,int,text,jsonb) from public,anon,authenticated;
grant execute on function public.mcp_propor_reserva(uuid,text,uuid,int,text,jsonb) to service_role;

create function public.mcp_concluir_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_resultado text)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int:=0; cont int; tab text; estado public.status_tarefa;
begin
 if p_tentativa is null or p_resultado is null or p_resultado not in ('propostas','bloqueado') then
  return jsonb_build_object('erro','Conclusão inválida.');
 end if;
 select t.produto_id,p.sku into produto,sku_atual from public.enriquecimento_tarefas t
 join public.produtos p on p.id=t.produto_id and p.loja_id=t.loja_id
 where t.id=p_tarefa and t.loja_id=p_loja;
 reserva:=public.mcp_reservar_tarefa_individual(p_loja,p_dono,p_tarefa,produto,sku_atual,p_tentativa,p_resultado='bloqueado');
 if reserva->>'ok' is distinct from 'true' then return reserva; end if;
 if p_resultado='propostas' then
  foreach tab in array array['produto_enriquecimento','produto_codigos','produto_aplicacoes'] loop
   -- Trava as evidências atuais, impedindo substituição concorrente antes da conclusão.
   execute format('select count(*) from (select id from public.%I where loja_id=$1 and produto_id=$2 and mcp_tarefa_id=$3 and mcp_tentativa=$4 and mcp_agente=$5 and status=''a_confirmar'' and nullif(btrim(fonte),'''') is not null for share) e',tab)
    into cont using p_loja,produto,p_tarefa,p_tentativa,p_dono;
   n:=n+cont;
  end loop;
  if n=0 then return jsonb_build_object('erro','Nenhuma proposta vinculada à tentativa.'); end if;
 end if;
 estado:=case when p_resultado='propostas' then 'concluida'::public.status_tarefa else 'falhou'::public.status_tarefa end;
 update public.enriquecimento_tarefas set status=estado,concluido_em=clock_timestamp(),lease_ate=null,lease_por=null
 where id=p_tarefa and loja_id=p_loja and mcp_agente_autorizado=p_dono and lease_por=p_dono
  and status='reivindicada' and tentativas=p_tentativa and lease_ate>clock_timestamp();
 if not found then return jsonb_build_object('erro','Reserva mudou ou venceu.'); end if;
 return jsonb_build_object('ok',true,'tarefa_id',p_tarefa,'status',estado,'propostas_registradas',n,'cadastro_homologado',false);
end $$;
revoke all on function public.mcp_concluir_reserva(uuid,text,uuid,int,text) from public,anon,authenticated;
grant execute on function public.mcp_concluir_reserva(uuid,text,uuid,int,text) to service_role;

-- Recuperação explícita: não transfere a reserva, preserva o registro anterior.
-- Uma tarefa encerrada permite novo ciclo pelo botão de enfileiramento existente.
create function public.mcp_encerrar_tarefa(p_loja uuid,p_tarefa uuid,p_produto uuid)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='3s' as $$
declare uid uuid:=auth.uid(); t public.enriquecimento_tarefas%rowtype;
begin
 if uid is null or not private.administra_loja(p_loja,uid) then
  raise exception 'Lojista não autorizado' using errcode='42501';
 end if;
 select * into t from public.enriquecimento_tarefas where loja_id=p_loja and id=p_tarefa and produto_id=p_produto
 and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%') for update;
 if not found or not (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=clock_timestamp())) then
  return jsonb_build_object('erro','Somente tarefa pendente ou reserva vencida pode ser encerrada.');
 end if;
 update public.enriquecimento_tarefas set status='falhou',concluido_em=clock_timestamp(),lease_ate=null,lease_por=null where id=t.id;
 perform private.auditar(p_loja,uid,'mcp.tarefa.encerrada','enriquecimento_tarefas',jsonb_build_object('tarefa_id',t.id,'agente',t.mcp_agente_autorizado,'tentativas',t.tentativas),jsonb_build_object('status','falhou','motivo','recuperacao_explicita'));
 return jsonb_build_object('ok',true,'tarefa_id',t.id,'status','falhou');
end $$;
revoke all on function public.mcp_encerrar_tarefa(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mcp_encerrar_tarefa(uuid,uuid,uuid) to authenticated;
