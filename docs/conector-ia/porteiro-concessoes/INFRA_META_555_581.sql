-- Candidato de infraestrutura de concessões #555/#578/#581, derivado de 3e51cef.
-- Fora de migrations. Carregar exclusivamente em transação PostgreSQL descartável e reverter.
-- Cria somente objetos de concessão originais; nenhum GRANT/REVOKE em objetos preexistentes.
-- Não instala uma segunda fila. Não ativa a autorização no gateway nem substitui a RPC de proposta.
-- Triggers de escritores usam try-lock para não esperar advisory enquanto detêm locks implícitos.
-- Validação concorrente independente ainda obrigatória; NÃO USAR EM PRODUÇÃO.
create table private.mcp_concessoes (
 id uuid primary key default gen_random_uuid(),
 loja_id uuid not null references public.lojas(id) on delete restrict,
 agente text not null check(agente ~ '^(mcp|oauth):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 escopo text not null check(escopo in ('produto','lote')),
 tipos text[] not null check(cardinality(tipos)>0),
 campos text[] not null check(cardinality(campos)>0 and campos <@ array['campo:peso_kg','campo:dimensoes','campo:marca_peca','campo:categoria_sugerida','campo:descricao_curta','campo:descricao_longa','codigo:oem','codigo:fabricante','codigo:cruzado','aplicacao:individual','bula:especificacoes','imagem:url','midia:foto','midia:banner','bula:rascunho']),
 limite_dia int not null check(limite_dia between 1 and 100),
 valido_ate timestamptz not null,
 autorizado_por uuid not null,
 autorizado_em timestamptz not null default clock_timestamp(),
 revogado_em timestamptz,
 motivo text not null check(length(btrim(motivo)) between 1 and 200),
 check(valido_ate>autorizado_em and valido_ate<=autorizado_em+interval '60 minutes')
);
-- Unicidade temporal sob lock por loja; expiração não é revogação.
create index mcp_concessao_por_agente on private.mcp_concessoes(loja_id,agente,valido_ate) where revogado_em is null;
create table private.mcp_concessao_alvos (
 concessao_id uuid not null references private.mcp_concessoes(id) on delete restrict,
 tarefa_id uuid not null references public.enriquecimento_tarefas(id) on delete restrict,
 produto_id uuid not null references public.produtos(id) on delete restrict,
 sku text not null, bling_id text not null, tipo text not null,
 primary key(concessao_id,tarefa_id,produto_id)
);
create table private.mcp_concessao_consumos (
 loja_id uuid not null references public.lojas(id) on delete restrict,
 agente text not null, dia date not null,
 produto_id uuid not null references public.produtos(id) on delete restrict,
 concessao_id uuid not null references private.mcp_concessoes(id) on delete restrict,
 primary key(loja_id,agente,dia,produto_id)
);
alter table private.mcp_concessoes enable row level security;
alter table private.mcp_concessao_alvos enable row level security;
alter table private.mcp_concessao_consumos enable row level security;
revoke all on private.mcp_concessoes,private.mcp_concessao_alvos,private.mcp_concessao_consumos from public,anon,authenticated;
grant select,insert on private.mcp_concessoes to service_role;
grant update (revogado_em) on private.mcp_concessoes to service_role;
grant select,insert on private.mcp_concessao_alvos,private.mcp_concessao_consumos to service_role;

-- Integridade da autorização no momento da gravação, sem novos objetos públicos.
-- RESTRICT protege a trilha de consentimento contra exclusão em cascata.
-- Exige reconciliar rotinas de expurgo e DOWN antes de promover a migration.
-- Não bloqueia a mudança legítima de situação/SKU do produto: a reserva
-- revalida a identidade atual; o alvo histórico conserva o snapshot original.
create function private.mcp_concessao_integridade_vinculo()
returns trigger language plpgsql security invoker set search_path='' as $$
declare valido boolean;
begin
 if tg_table_schema<>'private' then
  raise exception 'Tabela inesperada na guarda de concessão' using errcode='23503';
 end if;
 if tg_table_name='mcp_concessao_alvos' then
  select true into valido
  from private.mcp_concessoes g
  join public.enriquecimento_tarefas t on t.id=new.tarefa_id and t.loja_id=g.loja_id and t.produto_id=new.produto_id
  join public.produtos p on p.id=new.produto_id and p.loja_id=g.loja_id
  where g.id=new.concessao_id and t.tipo=new.tipo
    and p.sku=new.sku and p.bling_id::text=new.bling_id
    and t.mcp_agente_autorizado=g.agente
    and t.mcp_autorizado_por=g.autorizado_por and t.mcp_autorizado_em=g.autorizado_em
  for share of g,t,p nowait;
 elsif tg_table_name='mcp_concessao_consumos' then
  select true into valido
  from private.mcp_concessoes g
  join private.mcp_concessao_alvos a on a.concessao_id=g.id and a.produto_id=new.produto_id
  join public.enriquecimento_tarefas t on t.id=a.tarefa_id and t.produto_id=a.produto_id and t.loja_id=g.loja_id
  join public.produtos p on p.id=new.produto_id and p.loja_id=g.loja_id
  where g.id=new.concessao_id and g.loja_id=new.loja_id and g.agente=new.agente
  for share of g,t,p nowait;
 else
  raise exception 'Tabela inesperada na guarda de concessão' using errcode='23503';
 end if;
 if valido is distinct from true then
  raise exception 'Vínculo de concessão incompatível com loja, agente, produto ou tarefa' using errcode='23503';
 end if;
 return new;
end $$;
revoke all on function private.mcp_concessao_integridade_vinculo() from public,anon,authenticated;
grant execute on function private.mcp_concessao_integridade_vinculo() to service_role;
create trigger mcp_concessao_alvo_integridade before insert or update on private.mcp_concessao_alvos
 for each row execute function private.mcp_concessao_integridade_vinculo();
create trigger mcp_concessao_consumo_integridade before insert or update on private.mcp_concessao_consumos
 for each row execute function private.mcp_concessao_integridade_vinculo();

-- p_usuario vem do JWT verificado na Edge; só service_role pode chamar.
create function private.mcp_concessao_credencial(p_loja uuid,p_usuario uuid,p_agente text)
returns boolean language sql volatile security invoker set search_path='' as $$
 select coalesce(private.administra_loja(p_loja,p_usuario),false)
 and exists(select 1 from public.lojas where id=p_loja and ativa)
 and (exists(select 1 from public.loja_mcp_chaves k where 'mcp:'||k.id::text=p_agente and k.loja_id=p_loja and k.criada_por=p_usuario and k.revogada_em is null and k.expira_em>clock_timestamp() and 'propor'=any(k.escopos))
 or exists(select 1 from public.pair_sessoes s join public.pair_dispositivos d on d.id=s.dispositivo_id and d.loja_id=s.loja_id where 'oauth:'||s.id::text=p_agente and s.loja_id=p_loja and s.usuario_id=p_usuario and s.recurso='conector-mcp' and s.oauth_cliente_hash is not null and s.revogado_em is null and d.revogado_em is null and s.expira_em>clock_timestamp() and s.limite_ate>clock_timestamp() and 'mcp:propor'=any(s.escopos)));
$$;

-- GTIN válido: comprimento e dígito verificador GS1.
create function private.mcp_gtin_valido(v text)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare s text:=btrim(coalesce(v,'')); n int:=0; i int;
begin
 if s !~ '^([0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14})$' or s ~ '^0+$' then return false;end if;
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
create function private.mcp_serializar_escritor_loja()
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
  if not pg_try_advisory_xact_lock(hashtextextended('mcp_executor_loja:'||alvo::text,0)) then
   raise exception 'Escrita concorrente com reserva MCP; transação recusada' using errcode='55P03';
  end if;
 end loop;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
revoke all on function private.mcp_serializar_escritor_loja() from public,anon,authenticated;
grant execute on function private.mcp_serializar_escritor_loja() to service_role;
create trigger mcp_concessao_serializa_identidade before insert or delete or update of loja_id,sku,bling_id,gtin,situacao on public.produtos for each row execute function private.mcp_serializar_escritor_loja();
create trigger mcp_concessao_serializa_pausa before insert or update or delete on public.produto_automacao for each row execute function private.mcp_serializar_escritor_loja();
create trigger mcp_concessao_serializa_trava before insert or update or delete on public.produto_travas for each row execute function private.mcp_serializar_escritor_loja();
create trigger mcp_concessao_serializa_fila before insert or update or delete on public.enriquecimento_tarefas for each row execute function private.mcp_serializar_escritor_loja();

-- Prévia sem escrita; lote curto para permitir auditoria viva do Bling.
create function public.mcp_concessao_previa(p_loja uuid,p_usuario uuid,p_agente text,p_produtos uuid[])
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare p public.produtos%rowtype; t public.enriquecimento_tarefas%rowtype; v_id uuid; ant uuid; qtd int; tipo text; motivo text; alvos jsonb:='[]'; recusas jsonb:='[]'; tarefa uuid;
begin
 if private.mcp_concessao_credencial(p_loja,p_usuario,p_agente) is distinct from true then raise exception 'Lojista ou agente não autorizado' using errcode='42501';end if;
 if p_produtos is null or cardinality(p_produtos) not between 1 and 20 or (select count(distinct x) from unnest(p_produtos) x)<>cardinality(p_produtos) then raise exception 'Seleção de 1 a 20 IDs distintos obrigatória' using errcode='22023';end if;
 for v_id in select unnest(p_produtos) order by 1 loop
  motivo:=null; tarefa:=null; tipo:=null; ant:=null;
  select * into p from public.produtos q where q.loja_id=p_loja and q.id=v_id;
  if not found or p.situacao is distinct from 'A' or nullif(btrim(p.sku),'') is null or nullif(btrim(p.bling_id::text),'') is null then motivo:='identidade_ou_situacao';
  elsif exists(select 1 from public.produtos q where q.loja_id=p_loja and q.id<>p.id and (q.bling_id=p.bling_id or (q.situacao='A' and (upper(btrim(q.sku))=upper(btrim(p.sku)) or (private.mcp_gtin_valido(p.gtin) and private.mcp_gtin_valido(q.gtin) and lpad(btrim(q.gtin),14,'0')=lpad(btrim(p.gtin),14,'0')))))) then motivo:='sku_ou_bling_id_duplicado';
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

create function public.mcp_concessao_confirmar(p_loja uuid,p_usuario uuid,p_agente text,p_prev jsonb,p_campos text[],p_limite int,p_minutos int)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare ids uuid[]; atual jsonb; x jsonb; cid uuid; instante timestamptz; tipos text[];
begin
 if p_prev is null or jsonb_typeof(p_prev)<>'array' or jsonb_array_length(p_prev) not between 1 and 20 or p_campos is null or cardinality(p_campos)<1 or not(p_campos <@ array['campo:peso_kg','campo:dimensoes','campo:marca_peca','campo:categoria_sugerida','campo:descricao_curta','campo:descricao_longa','codigo:oem','codigo:fabricante','codigo:cruzado','aplicacao:individual','bula:especificacoes','imagem:url','midia:foto','midia:banner','bula:rascunho']) or p_limite is null or p_limite not between 1 and 100 or p_minutos is null or p_minutos not in (15,30,60) then raise exception 'Concessão inválida' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('mcp_executor_loja:'||p_loja::text,0));
 select array_agg((v->>'produto_id')::uuid order by v->>'produto_id'),array_agg(distinct v->>'tipo') into ids,tipos from jsonb_array_elements(p_prev) v;
 -- Mesma ordem do executor #578: advisory por loja, locks SHARE, depois fila.
 lock table public.produtos, public.produto_automacao, public.produto_travas in share mode;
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

create function private.mcp_concessao_vigente(p_loja uuid,p_agente text,p_tarefa uuid,p_produto uuid,p_campo text)
returns uuid language plpgsql volatile security invoker set search_path='' as $$
declare cid uuid;
begin
 select g.id into cid from private.mcp_concessoes g join private.mcp_concessao_alvos a on a.concessao_id=g.id
 join public.enriquecimento_tarefas t on t.id=a.tarefa_id and t.loja_id=g.loja_id and t.produto_id=a.produto_id
 join public.produtos p on p.id=a.produto_id and p.loja_id=g.loja_id
 where g.loja_id=p_loja and g.agente=p_agente and a.tarefa_id=p_tarefa and a.produto_id=p_produto
 and g.revogado_em is null and g.valido_ate>clock_timestamp() and t.mcp_agente_autorizado=p_agente and t.mcp_autorizado_por=g.autorizado_por and t.mcp_autorizado_em=g.autorizado_em
 and t.tipo=a.tipo and t.tipo=any(g.tipos) and p.situacao='A' and p.sku=a.sku and p.bling_id::text=a.bling_id
 and (p_campo is null or p_campo=any(g.campos)) and private.mcp_concessao_credencial(p_loja,g.autorizado_por,p_agente)
 for share of g;
 if cid is not null and (select count(*) from private.mcp_concessoes x where x.loja_id=p_loja and x.agente=p_agente and x.revogado_em is null and x.valido_ate>clock_timestamp())<>1 then return null; end if;
 return cid;
end $$;
create function private.mcp_concessao_cota(p_concessao uuid,p_produto uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from private.mcp_concessoes g where g.id=p_concessao and
  (exists(select 1 from private.mcp_concessao_consumos c where c.loja_id=g.loja_id and c.agente=g.agente and c.dia=(now() at time zone 'America/Sao_Paulo')::date and c.produto_id=p_produto)
   or (select count(*) from private.mcp_concessao_consumos c where c.loja_id=g.loja_id and c.agente=g.agente and c.dia=(now() at time zone 'America/Sao_Paulo')::date)<g.limite_dia));
$$;
create function public.mcp_concessao_listar(p_loja uuid,p_usuario uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when private.administra_loja(p_loja,p_usuario) and exists(select 1 from public.lojas where id=p_loja and ativa)
 then coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'agente',g.agente,'escopo',g.escopo,'campos',g.campos,'limite_dia',g.limite_dia,'valido_ate',g.valido_ate,'revogado_em',g.revogado_em,'tarefas',(select count(*) from private.mcp_concessao_alvos a where a.concessao_id=g.id),'consumo_dia',(select count(*) from private.mcp_concessao_consumos c where c.loja_id=g.loja_id and c.agente=g.agente and c.dia=(now() at time zone 'America/Sao_Paulo')::date),'dia_consumo',(now() at time zone 'America/Sao_Paulo')::date,'credencial_vigente',private.mcp_concessao_credencial(g.loja_id,g.autorizado_por,g.agente)) order by g.autorizado_em desc) from (select * from private.mcp_concessoes where loja_id=p_loja and autorizado_por=p_usuario order by autorizado_em desc limit 50) g),'[]'::jsonb)
 else null end;
$$;
create function public.mcp_concessao_revogar(p_loja uuid,p_usuario uuid,p_concessao uuid)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare g private.mcp_concessoes%rowtype; n int;
begin
 if private.administra_loja(p_loja,p_usuario) is distinct from true then raise exception 'Lojista não autorizado' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('mcp_executor_loja:'||p_loja::text,0));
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
