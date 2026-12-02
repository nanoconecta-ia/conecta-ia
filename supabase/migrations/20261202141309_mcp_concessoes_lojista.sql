-- PR #555: candidato versionável; somente CI descartável autorizado.
-- Produção proibida. B2: lock por loja compartilhado com escritores; validar concorrência no CI.
-- Adição restritiva ao Porteiro: nenhuma permissão existente é ampliada.
-- Tarefa 2: peso, dimensões, OEM candidato. Aplicações, cruzamentos, SEO,
-- mídias e classificação dependem das tarefas seguintes. Nenhuma aprovação automática.
create table if not exists private.mcp_concessoes (
 id uuid primary key default gen_random_uuid(),
 loja_id uuid not null references public.lojas(id) on delete cascade,
 agente text not null check(agente ~ '^(mcp|oauth):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 escopo text not null check(escopo in ('produto','lote')),
 tipos text[] not null check(cardinality(tipos)>0),
 campos text[] not null check(cardinality(campos)>0 and campos <@ array['campo:peso_kg','campo:dimensoes','campo:marca_peca','campo:categoria_sugerida','campo:descricao_curta','campo:descricao_longa','codigo:oem','codigo:fabricante','codigo:cruzado','aplicacao:individual','seo:catalogo','bula:especificacoes']),
 limite_dia int not null check(limite_dia between 1 and 100),
 valido_ate timestamptz not null,
 autorizado_por uuid not null,
 autorizado_em timestamptz not null default clock_timestamp(),
 revogado_em timestamptz,
 motivo text not null check(length(btrim(motivo)) between 1 and 200),
 check(valido_ate>autorizado_em and valido_ate<=autorizado_em+interval '60 minutes')
);
-- Unicidade temporal sob lock por loja; expiração não é revogação.
create index if not exists mcp_concessao_por_agente on private.mcp_concessoes(loja_id,agente,valido_ate) where revogado_em is null;
create table if not exists private.mcp_concessao_alvos (
 concessao_id uuid not null references private.mcp_concessoes(id) on delete cascade,
 tarefa_id uuid not null references public.enriquecimento_tarefas(id) on delete cascade,
 produto_id uuid not null references public.produtos(id) on delete cascade,
 sku text not null, bling_id text not null, tipo text not null,
 primary key(concessao_id,tarefa_id,produto_id)
);
create table if not exists private.mcp_concessao_consumos (
 loja_id uuid not null references public.lojas(id) on delete cascade,
 agente text not null, dia date not null,
 produto_id uuid not null references public.produtos(id) on delete cascade,
 concessao_id uuid not null references private.mcp_concessoes(id) on delete cascade,
 primary key(loja_id,agente,dia,produto_id)
);
alter table private.mcp_concessoes enable row level security;
alter table private.mcp_concessao_alvos enable row level security;
alter table private.mcp_concessao_consumos enable row level security;
revoke all on private.mcp_concessoes,private.mcp_concessao_alvos,private.mcp_concessao_consumos from public,anon,authenticated;
grant select,insert,update on private.mcp_concessoes to service_role;
grant select,insert on private.mcp_concessao_alvos,private.mcp_concessao_consumos to service_role;

-- p_usuario vem do JWT verificado na Edge; só service_role pode chamar.
create or replace function private.mcp_concessao_credencial(p_loja uuid,p_usuario uuid,p_agente text)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(private.administra_loja(p_loja,p_usuario),false)
 and exists(select 1 from public.lojas where id=p_loja and ativa)
 and (exists(select 1 from public.loja_mcp_chaves k where 'mcp:'||k.id::text=p_agente and k.loja_id=p_loja and k.criada_por=p_usuario and k.revogada_em is null and k.expira_em>now() and 'propor'=any(k.escopos))
 or exists(select 1 from public.pair_sessoes s join public.pair_dispositivos d on d.id=s.dispositivo_id and d.loja_id=s.loja_id where 'oauth:'||s.id::text=p_agente and s.loja_id=p_loja and s.usuario_id=p_usuario and s.recurso='conector-mcp' and s.oauth_cliente_hash is not null and s.revogado_em is null and d.revogado_em is null and s.expira_em>now() and s.limite_ate>now() and 'mcp:propor'=any(s.escopos)));
$$;

-- GTIN válido: comprimento e dígito verificador GS1.
create or replace function private.mcp_gtin_valido(v text)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare s text:=btrim(coalesce(v,'')); n int:=0; i int;
begin
 if s !~ '^([0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14})$' then return false;end if;
 for i in 1..length(s)-1 loop
  n:=n+substring(s from length(s)-i for 1)::int*(case when i%2=1 then 3 else 1 end);
 end loop;
 return (10-n%10)%10=right(s,1)::int;
end $$;
revoke all on function private.mcp_gtin_valido(text) from public,anon,authenticated;
grant execute on function private.mcp_gtin_valido(text) to service_role;

-- Serialização por loja: o mesmo lock cobre os escritores de identidade,
-- pausa, trava e fila. Sem isto, FOR SHARE não protege contra novas linhas.
-- NOWAIT nas linhas lidas evita ciclo com UPDATE que já bloqueou linha
-- antes do BEFORE ROW. Falha de lock = transação recusada (sem reserva).
create or replace function private.mcp_serializar_escritor_loja()
returns trigger language plpgsql security invoker set search_path='' as $$
declare a uuid; b uuid; alvo uuid;
begin
 -- O sync pode enviar as mesmas colunas de identidade num UPSERT idempotente.
 if tg_table_schema='public' and tg_table_name='produtos' and tg_op='UPDATE' then
  if (old.loja_id,old.sku,old.bling_id,old.gtin,old.situacao) is not distinct from (new.loja_id,new.sku,new.bling_id,new.gtin,new.situacao) then return new;end if;
 end if;
 if tg_op<>'INSERT' then a:=old.loja_id;end if;
 if tg_op<>'DELETE' then b:=new.loja_id;end if;
 for alvo in select distinct x from unnest(array[a,b]) x where x is not null order by x loop
  perform pg_advisory_xact_lock(hashtextextended('mcp-concessao:'||alvo::text,0));
 end loop;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
revoke all on function private.mcp_serializar_escritor_loja() from public,anon,authenticated;
grant execute on function private.mcp_serializar_escritor_loja() to service_role;
drop trigger if exists mcp_concessao_serializa_identidade on public.produtos;
create trigger mcp_concessao_serializa_identidade before insert or delete or update of loja_id,sku,bling_id,gtin,situacao on public.produtos for each row execute function private.mcp_serializar_escritor_loja();
drop trigger if exists mcp_concessao_serializa_pausa on public.produto_automacao;
create trigger mcp_concessao_serializa_pausa before insert or update or delete on public.produto_automacao for each row execute function private.mcp_serializar_escritor_loja();
drop trigger if exists mcp_concessao_serializa_trava on public.produto_travas;
create trigger mcp_concessao_serializa_trava before insert or update or delete on public.produto_travas for each row execute function private.mcp_serializar_escritor_loja();
drop trigger if exists mcp_concessao_serializa_fila on public.enriquecimento_tarefas;
create trigger mcp_concessao_serializa_fila before insert or update or delete on public.enriquecimento_tarefas for each row execute function private.mcp_serializar_escritor_loja();

-- Prévia sem escrita; lote curto para permitir auditoria viva do Bling.
create or replace function public.mcp_concessao_previa(p_loja uuid,p_usuario uuid,p_agente text,p_produtos uuid[])
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare p public.produtos%rowtype; t public.enriquecimento_tarefas%rowtype; v_id uuid; ant uuid; qtd int; tipo text; motivo text; alvos jsonb:='[]'; recusas jsonb:='[]'; tarefa uuid;
begin
 if private.mcp_concessao_credencial(p_loja,p_usuario,p_agente) is distinct from true then raise exception 'Lojista ou agente não autorizado' using errcode='42501';end if;
 if p_produtos is null or cardinality(p_produtos) not between 1 and 20 or (select count(distinct x) from unnest(p_produtos) x)<>cardinality(p_produtos) then raise exception 'Seleção de 1 a 20 IDs distintos obrigatória' using errcode='22023';end if;
 for v_id in select unnest(p_produtos) order by 1 loop
  motivo:=null; tarefa:=null; tipo:=null; ant:=null;
  select * into p from public.produtos q where q.loja_id=p_loja and q.id=v_id;
  if not found or p.situacao is distinct from 'A' or nullif(btrim(p.sku),'') is null or nullif(btrim(p.bling_id::text),'') is null then motivo:='identidade_ou_situacao';
  elsif exists(select 1 from public.produtos q where q.loja_id=p_loja and q.id<>p.id and (q.bling_id=p.bling_id or (q.situacao='A' and (upper(btrim(q.sku))=upper(btrim(p.sku)) or (private.mcp_gtin_valido(p.gtin) and btrim(q.gtin)=btrim(p.gtin)))))) then motivo:='sku_ou_bling_id_duplicado';
  elsif exists(select 1 from public.produto_automacao a where a.loja_id=p_loja and a.produto_id=p.id and a.pausado)
    or exists(select 1 from public.produto_travas a where a.loja_id=p_loja and a.produto_id=p.id and a.estado is distinct from 'liberado_propostas') then motivo:='pausado_ou_travado';
  else
   select count(*) into qtd from public.enriquecimento_tarefas x where x.loja_id=p_loja and x.produto_id=p.id and x.status in ('na_fila','reivindicada');
   if qtd=0 then
    select x.id into ant from public.enriquecimento_tarefas x where x.loja_id=p_loja and x.produto_id=p.id order by x.criado_em desc,x.id desc limit 1;
    tarefa:=md5('mcp-concessao:'||p_loja::text||':'||p.id::text||':'||coalesce(ant::text,'novo'))::uuid;tipo:='mcp:cadastro';
   elsif qtd=1 then
    select * into t from public.enriquecimento_tarefas x where x.loja_id=p_loja and x.produto_id=p.id and x.status in ('na_fila','reivindicada');
    if t.status='na_fila' and t.tentativas=0 and t.lease_por is null and t.lease_ate is null and (t.mcp_agente_autorizado is null or t.mcp_agente_autorizado=p_agente) then
     if t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%' then tarefa:=t.id;tipo:=t.tipo;
     elsif t.provedor_preferido='integrado' and t.tipo~'^[a-z0-9-]{1,80}$' then tarefa:=t.id;tipo:='mcp:cadastro:'||t.tipo;
     else motivo:='tipo_nao_autorizavel';end if;
    else motivo:='reserva_ou_vinculo_existente';end if;
   else motivo:='tarefas_concorrentes';end if;
  end if;
  if motivo is not null then recusas:=recusas||jsonb_build_array(jsonb_build_object('produto_id',v_id,'motivo',motivo));
  else alvos:=alvos||jsonb_build_array(jsonb_build_object('produto_id',p.id,'tarefa_id',tarefa,'sku',p.sku,'nome',p.nome,'bling_id',p.bling_id::text,'tipo',tipo));end if;
 end loop;
 return jsonb_build_object('ok',true,'tarefas',alvos,'ignoradas',recusas);
end $$;

create or replace function public.mcp_concessao_confirmar(p_loja uuid,p_usuario uuid,p_agente text,p_prev jsonb,p_campos text[],p_limite int,p_minutos int)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare ids uuid[]; atual jsonb; x jsonb; cid uuid; instante timestamptz; tipos text[];
begin
 if p_prev is null or jsonb_typeof(p_prev)<>'array' or jsonb_array_length(p_prev) not between 1 and 20 or p_campos is null or cardinality(p_campos)<1 or not(p_campos <@ array['campo:peso_kg','campo:dimensoes','campo:marca_peca','campo:categoria_sugerida','campo:descricao_curta','campo:descricao_longa','codigo:oem','codigo:fabricante','codigo:cruzado','aplicacao:individual','seo:catalogo','bula:especificacoes']) or p_limite is null or p_limite not between 1 and 100 or p_minutos is null or p_minutos not in (15,30,60) then raise exception 'Concessão inválida' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('mcp-concessao:'||p_loja::text,0));
 select array_agg((v->>'produto_id')::uuid order by v->>'produto_id'),array_agg(distinct v->>'tipo') into ids,tipos from jsonb_array_elements(p_prev) v;
 -- Identidade protegida pelo lock de loja + trigger; não bloquear UPDATE de colunas não identitárias.
 perform 1 from public.produto_automacao p where p.loja_id=p_loja and p.produto_id=any(ids) for share nowait;
 perform 1 from public.produto_travas p where p.loja_id=p_loja and p.produto_id=any(ids) for share nowait;
 perform 1 from public.enriquecimento_tarefas t where t.loja_id=p_loja and t.produto_id=any(ids) and t.status in ('na_fila','reivindicada') order by t.id for update nowait;
 atual:=public.mcp_concessao_previa(p_loja,p_usuario,p_agente,ids);
 if atual->'tarefas' is distinct from p_prev or jsonb_array_length(atual->'ignoradas')<>0 then return jsonb_build_object('erro','Prévia alterada. Revise novamente.');end if;
 instante:=clock_timestamp();
 if exists(select 1 from private.mcp_concessoes g where g.loja_id=p_loja and g.agente=p_agente and g.revogado_em is null and g.valido_ate>instante) then return jsonb_build_object('erro','Já existe concessão vigente. Revogue ou aguarde expirar.');end if;
 if (select count(distinct produto_id) from (select produto_id from private.mcp_concessao_consumos where loja_id=p_loja and agente=p_agente and dia=(instante at time zone 'America/Sao_Paulo')::date union select unnest(ids)) q)>p_limite then return jsonb_build_object('erro','Limite diário insuficiente para o lote.');end if;
 insert into private.mcp_concessoes(loja_id,agente,escopo,tipos,campos,limite_dia,valido_ate,autorizado_por,autorizado_em,motivo)
 values(p_loja,p_agente,case when cardinality(ids)=1 then 'produto' else 'lote' end,tipos,p_campos,p_limite,instante+make_interval(mins=>p_minutos),p_usuario,instante,'Autorização explícita de pesquisa e proposta') returning id into cid;
 for x in select value from jsonb_array_elements(p_prev) loop
  if exists(select 1 from public.enriquecimento_tarefas t where t.id=(x->>'tarefa_id')::uuid) then
   update public.enriquecimento_tarefas set tipo=x->>'tipo',provedor_preferido='automatico',mcp_agente_autorizado=p_agente,mcp_autorizado_por=p_usuario,mcp_autorizado_em=instante
   where id=(x->>'tarefa_id')::uuid and loja_id=p_loja and produto_id=(x->>'produto_id')::uuid and status='na_fila' and tentativas=0 and lease_por is null and lease_ate is null;
   if not found then raise exception 'Tarefa alterada';end if;
  else
   insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,provedor_preferido,mcp_agente_autorizado,mcp_autorizado_por,mcp_autorizado_em)
   values((x->>'tarefa_id')::uuid,p_loja,(x->>'produto_id')::uuid,x->>'tipo','automatico',p_agente,p_usuario,instante);
  end if;
  insert into private.mcp_concessao_alvos values(cid,(x->>'tarefa_id')::uuid,(x->>'produto_id')::uuid,x->>'sku',x->>'bling_id',x->>'tipo');
 end loop;
 perform private.auditar(p_loja,p_usuario,'mcp.concessao.autorizada','enriquecimento_tarefas',null,jsonb_build_object('concessao_id',cid,'agente',p_agente,'tarefas',p_prev,'campos',p_campos,'limite_dia',p_limite,'minutos',p_minutos));
 return jsonb_build_object('ok',true,'concessao_id',cid,'tarefas',p_prev,'valido_ate',instante+make_interval(mins=>p_minutos));
end $$;

create or replace function private.mcp_concessao_vigente(p_loja uuid,p_agente text,p_tarefa uuid,p_produto uuid,p_campo text)
returns uuid language plpgsql volatile security invoker set search_path='' as $$
declare cid uuid;
begin
 select g.id into cid from private.mcp_concessoes g join private.mcp_concessao_alvos a on a.concessao_id=g.id
 join public.enriquecimento_tarefas t on t.id=a.tarefa_id and t.loja_id=g.loja_id and t.produto_id=a.produto_id
 join public.produtos p on p.id=a.produto_id and p.loja_id=g.loja_id
 where g.loja_id=p_loja and g.agente=p_agente and a.tarefa_id=p_tarefa and a.produto_id=p_produto
 and g.revogado_em is null and g.valido_ate>clock_timestamp() and t.mcp_agente_autorizado=p_agente and t.mcp_autorizado_por=g.autorizado_por
 and t.tipo=a.tipo and t.tipo=any(g.tipos) and p.sku=a.sku and p.bling_id::text=a.bling_id
 and (p_campo is null or p_campo=any(g.campos)) and private.mcp_concessao_credencial(p_loja,g.autorizado_por,p_agente)
 for share of g;
 return cid;
end $$;
create or replace function private.mcp_concessao_cota(p_concessao uuid,p_produto uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from private.mcp_concessoes g where g.id=p_concessao and
  (exists(select 1 from private.mcp_concessao_consumos c where c.loja_id=g.loja_id and c.agente=g.agente and c.dia=(now() at time zone 'America/Sao_Paulo')::date and c.produto_id=p_produto)
   or (select count(*) from private.mcp_concessao_consumos c where c.loja_id=g.loja_id and c.agente=g.agente and c.dia=(now() at time zone 'America/Sao_Paulo')::date)<g.limite_dia));
$$;
create or replace function public.mcp_concessao_listar(p_loja uuid,p_usuario uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when private.administra_loja(p_loja,p_usuario) and exists(select 1 from public.lojas where id=p_loja and ativa)
 then coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'agente',g.agente,'escopo',g.escopo,'campos',g.campos,'limite_dia',g.limite_dia,'valido_ate',g.valido_ate,'revogado_em',g.revogado_em,'tarefas',(select count(*) from private.mcp_concessao_alvos a where a.concessao_id=g.id)) order by g.autorizado_em desc) from (select * from private.mcp_concessoes where loja_id=p_loja and autorizado_por=p_usuario order by autorizado_em desc limit 50) g),'[]'::jsonb)
 else null end;
$$;
create or replace function public.mcp_concessao_revogar(p_loja uuid,p_usuario uuid,p_concessao uuid)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare g private.mcp_concessoes%rowtype; n int;
begin
 if private.administra_loja(p_loja,p_usuario) is distinct from true then raise exception 'Lojista não autorizado' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('mcp-concessao:'||p_loja::text,0));
 update private.mcp_concessoes set revogado_em=clock_timestamp() where id=p_concessao and loja_id=p_loja and autorizado_por=p_usuario and revogado_em is null and valido_ate>clock_timestamp() returning * into g;
 if not found then return jsonb_build_object('erro','Concessão inexistente ou já revogada.');end if;
 -- Reivindicar já marca início da pesquisa. Tarefas nunca iniciadas são encerradas.
 -- As reivindicadas perdem imediatamente autorização de propor/concluir; preserva evidências.
 update public.enriquecimento_tarefas t set status='falhou',concluido_em=clock_timestamp(),lease_por=null,lease_ate=null
 from private.mcp_concessao_alvos a where a.concessao_id=g.id and a.tarefa_id=t.id and a.produto_id=t.produto_id and t.loja_id=g.loja_id and t.mcp_agente_autorizado=g.agente and t.status='na_fila' and t.tentativas=0;
 get diagnostics n=row_count;
 perform private.auditar(p_loja,p_usuario,'mcp.concessao.revogada','enriquecimento_tarefas',jsonb_build_object('concessao_id',g.id,'agente',g.agente),jsonb_build_object('encerradas',n));
 return jsonb_build_object('ok',true,'encerradas',n);
end $$;

revoke all on function private.mcp_concessao_credencial(uuid,uuid,text),private.mcp_concessao_vigente(uuid,text,uuid,uuid,text),private.mcp_concessao_cota(uuid,uuid),public.mcp_concessao_previa(uuid,uuid,text,uuid[]),public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],int,int),public.mcp_concessao_listar(uuid,uuid),public.mcp_concessao_revogar(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function private.mcp_concessao_credencial(uuid,uuid,text),private.mcp_concessao_vigente(uuid,text,uuid,uuid,text),private.mcp_concessao_cota(uuid,uuid),public.mcp_concessao_previa(uuid,uuid,text,uuid[]),public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],int,int),public.mcp_concessao_listar(uuid,uuid),public.mcp_concessao_revogar(uuid,uuid,uuid) to service_role;

create or replace function public.mcp_reservar_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text,p_tentativa int default null,p_encerrar_bloqueado boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' set lock_timeout = '3s' as $$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 concessao uuid;
 prazo timestamptz;
 cred_id uuid;
 usuario uuid;
 dispositivo uuid;
begin
 if p_loja is null or p_tarefa is null or p_produto is null or p_sku is null or btrim(p_sku)='' or length(p_sku)>80 or p_dono is null or p_dono !~ '^(mcp|oauth):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
  return jsonb_build_object('erro','Identificadores inválidos.');
 end if;
 -- Serializa por loja com triggers de escritores, depois por credencial.
 -- Pausa/trava/fila usam NOWAIT; identidade por MVCC sob o advisory lock compartilhado com o escritor.
 perform pg_advisory_xact_lock(hashtextextended('mcp-concessao:'||p_loja::text,0));
 perform pg_advisory_xact_lock(hashtextextended(p_loja::text||':'||p_dono,0));
 perform 1 from public.produto_automacao a where a.loja_id=p_loja and a.produto_id=p_produto for share nowait;
 perform 1 from public.produto_travas a where a.loja_id=p_loja and a.produto_id=p_produto for share nowait;
 select * into t from public.enriquecimento_tarefas
 where loja_id=p_loja and id=p_tarefa and produto_id=p_produto for update nowait;
 if not found or not (t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%') then
  return jsonb_build_object('erro','Tarefa específica não autorizada para MCP.');
 end if;
 if p_tentativa is not null and (t.status<>'reivindicada' or t.lease_por is distinct from p_dono or t.tentativas<>p_tentativa or t.lease_ate is null or t.lease_ate<=clock_timestamp()) then
  return jsonb_build_object('erro','Reserva inexistente, vencida ou de outra tentativa.');
 end if;
 if t.mcp_agente_autorizado is distinct from p_dono or t.mcp_autorizado_por is null or t.mcp_autorizado_em is null then
  return jsonb_build_object('erro','Tarefa não autorizada para esta credencial.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku;
 if not found or (not (p_tentativa is not null and p_encerrar_bloqueado) and (p.situacao is distinct from 'A' or p.bling_id is null or btrim(p.bling_id::text)='')) then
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
 concessao:=private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,p_produto,null);
 if concessao is null then return jsonb_build_object('erro','Tarefa específica não autorizada para MCP: concessão ausente, expirada ou revogada.');end if;
 if exists(select 1 from public.produtos q where q.loja_id=p_loja and q.id<>p_produto and
 (q.bling_id=p.bling_id or (q.situacao='A' and (upper(btrim(q.sku))=upper(btrim(p.sku)) or (private.mcp_gtin_valido(p.gtin) and btrim(q.gtin)=btrim(p.gtin)))))) then
 return jsonb_build_object('erro','SKU ou ID Bling duplicado no espelho.');end if;
 if p_tentativa is null and not private.mcp_concessao_cota(concessao,p_produto) then return jsonb_build_object('erro','Limite diário atingido.');end if;
 instante:=clock_timestamp();
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and lease_por=p_dono and status='reivindicada' and lease_ate>instante and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Credencial possui outra reserva vigente.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  prazo:=t.lease_ate;
 elsif p_tentativa is null and t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  select least(instante+interval '30 minutes',g.valido_ate) into prazo from private.mcp_concessoes g where g.id=concessao;
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1,mcp_sku_reservado=p.sku,mcp_bling_id_reservado=p.bling_id::text
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 if p_tentativa is null then
 insert into private.mcp_concessao_consumos(loja_id,agente,dia,produto_id,concessao_id) values(p_loja,p_dono,(clock_timestamp() at time zone 'America/Sao_Paulo')::date,p_produto,concessao) on conflict do nothing;
 end if;
 return jsonb_build_object('ok',true,'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;


-- T3: somente propostas. Fonte aceitável sintaticamente não equivale a fato comprovado.
create or replace function private.mcp_fonte_valida(v text)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare s text:=btrim(coalesce(v,'')); h text; caminho text;
begin
 if length(s) not between 8 and 600 or s~'[[:cntrl:]]' then return false;end if;
 if s~'^//' or s~'(^|[^0-9])([0-9]{1,3}\.){3}[0-9]{1,3}([^0-9]|$)' then return false;end if;
 if s !~* '(https?:|://|www\.)' then
  return s !~* '(vertexaisearch|google\.com/url|bing\.com/ck|localhost|mercadolivre\.com\.br|bit\.ly|tinyurl\.com|(^|[^a-z])t\.co([^a-z]|$))';
 end if;
 if s !~* '^https://[a-z0-9.-]+(/[^[:space:]\\]*)?$' then return false;end if;
 h:=substring(lower(s) from '^https://([a-z0-9.-]+)');
 if h is null or h !~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$' or strpos(h,'..')>0 then return false;end if;
 if h~'(^|\.)(localhost|local|internal|lan|test|invalid|onion)$' or h~'(^|\.)(vertexaisearch\.cloud\.google\.com|bit\.ly|tinyurl\.com|t\.co|mercadolivre\.com\.br|mercadolibre\.com|googleadservices\.com|amzn\.to|shopee\.com\.br|amazon\.com\.br)$' then return false;end if;
 caminho:=substring(s from length('https://')+length(h)+1);
 if (h~'(^|\.)google\.[a-z.]+$' and caminho~*'^/(url|search)([/?#]|$)') or (h~'(^|\.)bing\.com$' and caminho~*'^/(ck|search)([/?#]|$)') then return false;end if;
 return s !~* '(%(2f|5c|3a|40|00)|[?&](token|access_token|signature|key|api_key|url|redirect|target)=)';
end $$;
revoke all on function private.mcp_fonte_valida(text) from public,anon,authenticated;
grant execute on function private.mcp_fonte_valida(text) to service_role;

-- A fonte primária de aplicação precisa constar no registro técnico, com localizador exato.
create or replace function private.mcp_fonte_primaria(v text)
returns boolean language sql stable security invoker set search_path='' as $$
 select private.mcp_fonte_valida(v) and exists(
  select 1 from public.fontes f where f.tipo in ('catalogo_montadora','epc','doc_fabricante_componente','boletim_servico','homologacao')
   and (btrim(f.url)=btrim(v) or btrim(f.documento)=btrim(v)));
$$;
revoke all on function private.mcp_fonte_primaria(text) from public,anon,authenticated;
grant execute on function private.mcp_fonte_primaria(text) to service_role;

-- Texto livre de contraindicação não é decidível de modo confiável por regex:
-- qualquer alerta aprovado pertinente ao produto/código exige revisão humana.
create or replace function private.mcp_bula_bloqueia(p_loja uuid,p_produto uuid,p_codigo text)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.produto_bula b where b.loja_id=p_loja and b.produto_id=p_produto and b.status='aprovada' and cardinality(b.contraindicacoes)>0)
 or exists(select 1 from public.produto_aplicacoes a where a.loja_id=p_loja and a.produto_id=p_produto and a.status='aprovado' and nullif(btrim(a.contraindicacao),'') is not null)
 or exists(select 1 from public.peca_contraindicacoes c join public.pecas_ref r on r.id=c.peca_id
   where c.status='aprovado' and r.status='aprovado' and (
   exists(select 1 from public.produto_pecas_ref pp where pp.loja_id=p_loja and pp.produto_id=p_produto and pp.peca_id=r.id and pp.status='aprovado')
   or (p_codigo is not null and upper(btrim(r.codigo))=upper(btrim(p_codigo)))
   or exists(select 1 from public.produto_codigos k where k.loja_id=p_loja and k.produto_id=p_produto and k.status='aprovado' and k.tipo in ('oem','fabricante') and upper(btrim(k.valor))=upper(btrim(r.codigo)) and (p_codigo is null or upper(btrim(k.valor))=upper(btrim(p_codigo))))));
$$;
revoke all on function private.mcp_bula_bloqueia(uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.mcp_bula_bloqueia(uuid,uuid,text) to service_role;
grant select on public.peca_contraindicacoes to service_role;

-- Defesa SQL além do validador TS. Aceitar texto SEO somente em formatos determinísticos
-- compostos de fatos aprovados no SKU; não inferir equivalência, veículo ou originalidade.
create or replace function private.mcp_seo_fiel(p_loja uuid,p_produto uuid,p_campo text,p_texto text)
returns boolean language sql stable security invoker set search_path='' as $$
 select length(btrim(coalesce(p_texto,''))) between 1 and 4000
 and p_texto !~* '(original|genu[ií]n|homologad|certificad)'
 and (
  exists(select 1 from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=p_produto and c.status='aprovado'
    and c.tipo in ('oem','fabricante') and private.mcp_fonte_valida(c.fonte) and
    (p_texto=case c.tipo when 'oem' then 'Código OEM: ' else 'Código fabricante: ' end||c.valor||'.'
     or (p_campo='tags' and p_texto=c.valor)))
  or exists(select 1 from public.produto_enriquecimento e where e.loja_id=p_loja and e.produto_id=p_produto and e.status='aprovado'
    and private.mcp_fonte_valida(e.fonte) and (
      (e.campo='peso_kg' and (e.valor#>>'{}')~'^[0-9]+(\.[0-9]+)?$' and p_texto='Peso: '||(e.valor#>>'{}')||' kg.')
      or (e.campo='marca_peca' and p_texto='Marca da peça: '||(e.valor#>>'{}')||'.')))
  or exists(select 1 from public.produto_aplicacoes a join public.marcas b on b.id=a.marca_veiculo_id and b.loja_id=a.loja_id and b.tipo='veiculo' and b.status='aprovado'
    where a.loja_id=p_loja and a.produto_id=p_produto and a.status='aprovado' and private.mcp_fonte_valida(a.fonte)
      and a.ano_inicial is not null and a.ano_final is not null and nullif(btrim(a.motorizacao),'') is not null
      and p_texto='Aplicação: '||b.nome||' '||a.modelo||' '||a.motorizacao||' '||a.ano_inicial::text||'-'||a.ano_final::text||'.')
 );
$$;
revoke all on function private.mcp_seo_fiel(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function private.mcp_seo_fiel(uuid,uuid,text,text) to service_role;

alter table public.produto_aplicacoes add column if not exists mcp_evidencia jsonb;
-- A lista anterior não cobria os campos de SEO e espec:* já reconhecidos pelo handler.
alter table public.produto_enriquecimento drop constraint if exists produto_enriquecimento_campo_valido;
alter table public.produto_enriquecimento add constraint produto_enriquecimento_campo_valido
 check (campo in ('marca_peca','descricao_curta','descricao_longa','peso_kg','dimensoes','categoria_sugerida','ncm_sugerido','tags','seo_titulo','seo_descricao') or campo~'^espec:[a-z0-9_]{2,30}$');

create or replace function public.mcp_propor_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_operacao text,p_args jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int; campo text; concessao uuid; conf numeric; tipo text; codigo text; texto text; inicio int; fim int; data_fonte date; tipo_codigo text; marca_id uuid; fisico text; motor text; esperado text; lido text; atributo record; valor_prop jsonb;
begin
 produto:=(p_args->>'p_produto')::uuid;
 if produto is null or p_dono is null or p_args->>'p_loja' is distinct from p_loja::text then
  return jsonb_build_object('erro','Identidade da proposta inválida.');
 end if;
 if p_tarefa is null or p_tentativa is null then
  return jsonb_build_object('erro','Proposta MCP avulsa não autorizada. Informe tarefa_id e tentativa.');
 else
 select sku into sku_atual from public.produtos where loja_id=p_loja and id=produto;
 reserva:=public.mcp_reservar_tarefa_individual(p_loja,p_dono,p_tarefa,produto,sku_atual,p_tentativa,false);
 if reserva->>'ok' is distinct from 'true' then return reserva; end if;
 tipo:=p_args->>'p_tipo';texto:=p_args->>'p_campo';
 if p_operacao='enriquecimento_propor' then
  begin valor_prop:=(p_args->>'p_valor')::jsonb; exception when invalid_text_representation then valor_prop:=p_args->'p_valor';end;
  if valor_prop is null or valor_prop='null'::jsonb or nullif(btrim(valor_prop#>>'{}'),'') is null then return jsonb_build_object('erro','valor_invalido');end if;
 end if;
 campo:=case p_operacao
  when 'codigo_propor' then case when tipo in ('oem','fabricante') then 'codigo:'||tipo when tipo in ('similar','substituto') then 'codigo:cruzado' end
  when 'aplicacao_propor' then 'aplicacao:individual'
  when 'enriquecimento_propor' then case when texto in ('peso_kg','dimensoes','marca_peca','categoria_sugerida','descricao_curta','descricao_longa') then 'campo:'||texto when texto in ('seo_titulo','seo_descricao','tags') then 'seo:catalogo' when texto~'^espec:[a-z0-9_]{2,30}$' then 'bula:especificacoes' end
 end;
 if campo is null or jsonb_typeof(p_args->'p_confianca') is distinct from 'number' then return jsonb_build_object('erro','campo_ou_confianca_invalida');end if;
 if jsonb_typeof(p_args->'p_fonte') is distinct from 'string' or not private.mcp_fonte_valida(p_args->>'p_fonte') then return jsonb_build_object('erro','fonte_invalida');end if;
 conf:=(p_args->>'p_confianca')::numeric;
 if conf<0 or conf>1 then return jsonb_build_object('erro','Confiança inválida.');end if;
 concessao:=private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,produto,campo);
 if concessao is null and campo in ('campo:descricao_curta','campo:descricao_longa') then concessao:=private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,produto,'seo:catalogo');end if;
 if concessao is null then return jsonb_build_object('erro','Campo não autorizado pela concessão.');end if;
 if campo='codigo:cruzado' and not exists(select 1 from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=produto and c.tipo='oem' and (c.status='aprovado' or (c.status='a_confirmar' and c.mcp_tarefa_id=p_tarefa and c.mcp_tentativa=p_tentativa and c.mcp_agente=p_dono and private.mcp_fonte_valida(c.fonte)))) then
  return jsonb_build_object('erro','sem_oem_comprovado');end if;
 if p_operacao='aplicacao_propor' then
  if coalesce(p_args->>'p_base','') not in ('versao_do_veiculo','cruzamento_codigo_oem') or coalesce(p_args->>'p_fonte_tipo','') not in ('catalogo_fabricante','manual_montadora','cruzamento_codigo_oem') or not private.mcp_fonte_primaria(p_args->>'p_fonte') then return jsonb_build_object('erro','fonte_primaria_ou_base_invalida');end if;
  if exists(select 1 from unnest(array['p_marca','p_modelo','p_motorizacao','p_codigo','p_tipo_ano','p_fonte_data']) k where nullif(btrim(p_args->>k),'') is null) or (p_args->>'p_tipo_ano') not in ('importacao_brasil','comercializacao_brasil','ano_modelo_crlv','fabricacao') then return jsonb_build_object('erro','aplicacao_individual_incompleta');end if;
  if concat_ws(' ',p_args->>'p_marca',p_args->>'p_modelo',p_args->>'p_motorizacao')~*'([/;,+]|[[:space:]](e|ou|and)[[:space:]])' then return jsonb_build_object('erro','aplicacao_nao_individual');end if;
  begin
   inicio:=(p_args->>'p_ano_inicial')::int;fim:=(p_args->>'p_ano_final')::int;data_fonte:=(p_args->>'p_fonte_data')::date;
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then return jsonb_build_object('erro','anos_ou_data_invalidos');end;
  if inicio is null or inicio not between 1950 and least(2100,extract(year from current_date)::int+1) or (fim is null and coalesce(p_args->>'p_em_producao','false')<>'true') or (fim is not null and fim not between inicio and least(2100,extract(year from current_date)::int+1)) or data_fonte is null or data_fonte>current_date or (p_args->>'p_fonte_data') !~ '^\d{4}-\d{2}-\d{2}$' then return jsonb_build_object('erro','anos_ou_data_invalidos');end if;
  codigo:=btrim(p_args->>'p_codigo');
  select c.tipo into tipo_codigo from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=produto and c.tipo in ('oem','fabricante') and upper(btrim(c.valor))=upper(codigo) and (c.status='aprovado' or (c.status='a_confirmar' and c.mcp_tarefa_id=p_tarefa and c.mcp_tentativa=p_tentativa and c.mcp_agente=p_dono and private.mcp_fonte_valida(c.fonte))) order by case c.tipo when 'oem' then 0 else 1 end limit 1;
  if not found then return jsonb_build_object('erro','sem_codigo_conferido');end if;
  motor:=upper(concat_ws(' ',p_args->>'p_motorizacao',p_args->>'p_versao'));
  if private.mcp_bula_bloqueia(p_loja,produto,codigo) then return jsonb_build_object('erro','contraindicacao_ou_divergencia_fisica');end if;
  for atributo in select e.campo,e.valor#>>'{}' as valor from public.produto_enriquecimento e where e.loja_id=p_loja and e.produto_id=produto and e.status='aprovado' and e.campo in ('espec:codigo_motor','espec:valvulas','espec:norma_euro') loop
   esperado:=upper(btrim(atributo.valor));
   lido:=case atributo.campo when 'espec:codigo_motor' then substring(motor from '\m([A-Z][0-9][A-Z0-9]{2,5})\M') when 'espec:valvulas' then substring(motor from '\m(8|12|16|20|24|32)[[:space:]]*(V\M|V[ÁA]LVULAS\M)') else substring(motor from '\mEURO[[:space:]]*([1-9])\M') end;
   if atributo.campo<>'espec:codigo_motor' then esperado:=regexp_replace(esperado,'[^0-9]','','g');end if;
   if nullif(esperado,'') is not null and lido is not null and esperado<>lido then return jsonb_build_object('erro','contraindicacao_ou_divergencia_fisica');end if;
  end loop;
  select b.id into marca_id from public.marcas b where b.loja_id=p_loja and b.tipo='veiculo' and b.status='aprovado' and lower(btrim(b.nome))=lower(btrim(p_args->>'p_marca')) limit 1;
 elsif p_operacao='enriquecimento_propor' and texto in ('descricao_curta','descricao_longa','seo_titulo','seo_descricao','tags') then
  if private.mcp_bula_bloqueia(p_loja,produto,null) then return jsonb_build_object('erro','contraindicacao_ou_divergencia_fisica');end if;
  if not private.mcp_seo_fiel(p_loja,produto,texto,valor_prop#>>'{}') then return jsonb_build_object('erro','seo_sem_fato_comprovado');end if;
 end if;
 perform set_config('conecta.mcp_proposta',jsonb_build_object('loja',p_loja,'produto',produto,'tarefa',p_tarefa,'tentativa',p_tentativa,'agente',p_dono)::text,true);
 end if;
 perform set_config('conecta.mcp_gravacoes','0',true);
 case p_operacao
 when 'enriquecimento_propor' then
  perform public.enriquecimento_propor(p_loja,produto,p_args->>'p_campo',valor_prop,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'codigo_propor' then
  perform public.codigo_propor(p_loja,produto,p_args->>'p_tipo',p_args->>'p_valor',p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'aplicacao_propor' then
  insert into public.produto_aplicacoes(loja_id,produto_id,marca_veiculo_id,modelo,motorizacao,ano_inicial,ano_final,codigo_oem,fonte,coletado_em,confianca,status,mcp_evidencia)
  values(p_loja,produto,marca_id,p_args->>'p_modelo',p_args->>'p_motorizacao',inicio,fim,codigo,p_args->>'p_fonte',now(),least(conf,0.7),'a_confirmar',jsonb_build_object('marca_veiculo',p_args->>'p_marca','tipo_ano',p_args->>'p_tipo_ano','base',p_args->>'p_base','fonte_tipo',p_args->>'p_fonte_tipo','fonte_data',data_fonte,'tipo_codigo',tipo_codigo,'em_producao',p_args->>'p_em_producao','versao',p_args->>'p_versao','regime',p_args->>'p_regime'));
 else raise exception 'Operação não autorizada' using errcode='42501';
 end case;
 n:=current_setting('conecta.mcp_gravacoes')::int;
 perform set_config('conecta.mcp_proposta','',true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 if p_tarefa is not null and n=0 then return jsonb_build_object('erro','Nenhuma proposta nova persistida.'); end if;
 return jsonb_build_object('ok',true,'gravadas',n);
end $$;
