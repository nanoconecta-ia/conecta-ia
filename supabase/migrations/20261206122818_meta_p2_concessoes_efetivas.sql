-- Implementação independente do GPT, candidata a reconciliação com #581.
-- Gerada a partir dos quatro SQL aprovados no CI isolado; sem deploy.

-- Origem: INFRA_META_555_581.sql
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


-- Origem: ESCOPO_META_581.sql
-- Minuta da reconciliação #555/#581, fora de migrations. Somente teste descartável.
-- Classificador puro: NÃO concede autorização, não consulta nem grava produto.
-- Escopos novos de mídia e bula exigem consentimento específico; não migrar
-- concessões antigas para esses escopos automaticamente.
create function private.mcp_concessao_campo(p_operacao text,p_args jsonb)
returns text language sql immutable security invoker set search_path='' as $$
 select case
 when jsonb_typeof(p_args) is distinct from 'object' then null
 when p_operacao='enriquecimento_propor' then
  case
   when p_args->>'p_campo' in ('peso_kg','dimensoes','marca_peca','categoria_sugerida','descricao_curta','descricao_longa')
    then 'campo:'||(p_args->>'p_campo')
   when p_args->>'p_campo' in ('espec:codigo_motor','espec:valvulas','espec:norma_euro')
    then 'bula:especificacoes'
   else null end
 when p_operacao='codigo_propor' then
  case
   when p_args->>'p_tipo' in ('oem','fabricante') then 'codigo:'||(p_args->>'p_tipo')
   when p_args->>'p_tipo' in ('similar','substituto') then 'codigo:cruzado'
   else null end
 when p_operacao='aplicacao_propor' then 'aplicacao:individual'
 when p_operacao='imagem_propor' then 'imagem:url'
 when p_operacao='bula_propor' then 'bula:rascunho'
 when p_operacao='midia_privada_propor' then
  case
   when p_args->>'p_finalidade'='foto_produto' and p_args->>'p_modo' is null and p_args->>'p_aplicacao_id' is null then 'midia:foto'
   when p_args->>'p_finalidade'='banner' and p_args->>'p_modo'='institucional' and p_args->>'p_aplicacao_id' is null then 'midia:banner'
   when p_args->>'p_finalidade'='banner' and p_args->>'p_modo'='por_veiculo' and nullif(btrim(p_args->>'p_aplicacao_id'),'') is not null then 'midia:banner'
   else null end
 else null end;
$$;
-- Privilégios exclusivamente do novo classificador, sem alterar objetos existentes.
revoke all on function private.mcp_concessao_campo(text,jsonb) from public,anon,authenticated;
grant execute on function private.mcp_concessao_campo(text,jsonb) to service_role;
-- Antes de integrar: validar os campos na lista fechada da concessão e chamar somente
-- após a autorização canônica da reserva, antes de download e de persistência.
-- NULL = recusa. O classificador não substitui nenhum validador da #581.


-- Origem: RESERVA_META_555_581.sql
-- T3: somente propostas. Fonte aceitável sintaticamente não equivale a fato comprovado.
create function private.mcp_fonte_valida(v text)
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

-- Candidato de integração #555, #578 e #581, exclusivamente no teste transacional.
-- Requer INFRA_META_555_581.sql e ESCOPO_META_581.sql. NÃO instalar em runtime.
-- Preserva a RPC canônica e ACL; adiciona concessão obrigatória, cota e escopo.
-- C2/C4 persistência candidata, exige validadores APLICACAO_EVIDENCIA_META_581.sql.
create or replace function public.mcp_reservar_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text,p_tentativa int default null,p_encerrar_bloqueado boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' set lock_timeout = '3s' as $$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 concessao uuid;
 limite_concessao timestamptz;
 campos_concessao text[];
 limite_credencial timestamptz;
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
  select criada_por, expira_em into usuario, limite_credencial from public.loja_mcp_chaves
   where id=cred_id and loja_id=p_loja and revogada_em is null
     and expira_em>clock_timestamp() and 'propor'=any(escopos) for share;
  if not found then return jsonb_build_object('erro','Credencial MCP inválida ou revogada.'); end if;
 else
  select usuario_id,dispositivo_id,least(expira_em,limite_ate) into usuario,dispositivo,limite_credencial from public.pair_sessoes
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
 if concessao is null then return jsonb_build_object('erro','Concessão específica ausente, expirada ou revogada.'); end if;
 if exists(select 1 from public.produtos q where q.loja_id=p_loja and q.id<>p_produto and
 (q.bling_id=p.bling_id or (q.situacao='A' and (upper(btrim(q.sku))=upper(btrim(p.sku)) or (private.mcp_gtin_valido(p.gtin) and private.mcp_gtin_valido(q.gtin) and lpad(btrim(q.gtin),14,'0')=lpad(btrim(p.gtin),14,'0')))))) then
  return jsonb_build_object('erro','Identidade física duplicada no espelho.'); end if;
 select valido_ate,campos into limite_concessao,campos_concessao from private.mcp_concessoes where id=concessao;
 instante:=clock_timestamp();
 if limite_concessao is null or limite_concessao<=instante then return jsonb_build_object('erro','Concessão expirada.'); end if;
 if limite_credencial is null or limite_credencial<=instante then return jsonb_build_object('erro','Credencial expirada.'); end if;
 if p_tentativa is null and not private.mcp_concessao_cota(concessao,p_produto) then return jsonb_build_object('erro','Limite diário atingido.'); end if;
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and status='reivindicada' and (lease_ate is null or lease_ate>instante) and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Loja possui outra reserva MCP vigente; aguarde encerramento.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  if t.lease_ate>least(limite_concessao,limite_credencial) then return jsonb_build_object('erro','Reserva excede concessão ou credencial vigente.'); end if;
  prazo:=t.lease_ate;
 elsif p_tentativa is null and t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=least(instante+interval '30 minutes',limite_concessao,limite_credencial);
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1,mcp_sku_reservado=p.sku,mcp_bling_id_reservado=p.bling_id::text
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 if p_tentativa is null then
  insert into private.mcp_concessao_consumos(loja_id,agente,dia,produto_id,concessao_id) values(p_loja,p_dono,(now() at time zone 'America/Sao_Paulo')::date,p_produto,concessao) on conflict do nothing;
 end if;
 return jsonb_build_object('ok',true,'contrato_aplicacao','meta-c2-recibo-v1','campos_autorizados',to_jsonb(campos_concessao),'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;

create or replace function public.mcp_propor_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_operacao text,p_args jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int; resultado jsonb; midia uuid; autor uuid; caminho text; campo_concessao text; evidencia jsonb; aplicacao_id uuid; valor_descricao jsonb; consentidor uuid; v_recibo jsonb; v_recibos int; v_id_anterior uuid;
begin
 -- Alias versionado interno; mesma RPC/autoridade e escopo canônico.
 -- Um banco anterior recusa a operação desconhecida em vez de descartar metadados.
 if p_operacao='aplicacao_propor_meta_c2' then p_operacao:='aplicacao_propor';end if;
 produto:=(p_args->>'p_produto')::uuid;
 if produto is null or p_dono is null or p_args->>'p_loja' is distinct from p_loja::text then
  return jsonb_build_object('erro','Identidade da proposta inválida.');
 end if;
 -- O fluxo MCP não aceita mais propostas avulsas; a identidade vem da
 -- reserva individual e do snapshot físico, nunca de uma busca por SKU.
 if p_tarefa is null or p_tentativa is null or p_tentativa not between 1 and 3 then
  return jsonb_build_object('erro','Informe tarefa_id e tentativa da reserva autorizada.');
 end if;
 select sku into sku_atual from public.produtos where loja_id=p_loja and id=produto;
 reserva:=public.mcp_reservar_tarefa_individual(p_loja,p_dono,p_tarefa,produto,sku_atual,p_tentativa,false);
 if reserva->>'ok' is distinct from 'true' then return reserva; end if;
 -- A RPC acima detém os locks da loja/produto/pausa/credencial e da tarefa
 -- até o commit. Confirmar snapshot completo mesmo para reservas legadas.
 if not exists(
  select 1 from public.enriquecimento_tarefas t
  join public.produtos p on p.id=t.produto_id and p.loja_id=t.loja_id
  where t.loja_id=p_loja and t.id=p_tarefa and t.produto_id=produto
   and t.status='reivindicada' and t.lease_por=p_dono and t.tentativas=p_tentativa
   and t.lease_ate>clock_timestamp() and p.situacao='A'
   and nullif(btrim(t.mcp_bling_id_reservado),'') is not null
   and t.mcp_sku_reservado=p.sku and t.mcp_bling_id_reservado=p.bling_id::text
   and (not(p_args ? 'p_bling_id') or p_args->>'p_bling_id'=p.bling_id::text)
   and (not(p_args ? 'p_sku') or p_args->>'p_sku'=p.sku)
 ) then return jsonb_build_object('erro','Identidade física reservada divergente ou incompleta.'); end if;
 campo_concessao:=private.mcp_concessao_campo(p_operacao,p_args);
 if campo_concessao is null or private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,produto,campo_concessao) is null then
  return jsonb_build_object('erro','Campo não autorizado pela concessão.');
 end if;
 if p_operacao in ('enriquecimento_propor','codigo_propor','aplicacao_propor','bula_propor') and
  (jsonb_typeof(p_args->'p_fonte') is distinct from 'string' or not private.mcp_fonte_valida(p_args->>'p_fonte')) then
  return jsonb_build_object('erro','fonte_invalida');
 end if;
 if p_operacao in ('enriquecimento_propor','codigo_propor','aplicacao_propor') then
  if jsonb_typeof(p_args->'p_confianca') is distinct from 'number' then return jsonb_build_object('erro','confianca_invalida'); end if;
  if (p_args->>'p_confianca')::numeric not between 0 and 1 then return jsonb_build_object('erro','confianca_invalida'); end if;
 end if;
 -- C1 da #555: OEM aprovado ou evidência OEM da MESMA tentativa, com fonte válida.
 -- Escopo cruzado sozinho não prova equivalência. O rascunho continua a_confirmar.
 if campo_concessao='codigo:cruzado' then
  perform 1 from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=produto and c.tipo='oem'
   and private.mcp_fonte_valida(c.fonte)
   and (c.status='aprovado' or (c.status='a_confirmar' and c.mcp_tarefa_id=p_tarefa and c.mcp_tentativa=p_tentativa and c.mcp_agente=p_dono))
   for share;
  if not found then return jsonb_build_object('erro','sem_oem_comprovado');end if;
 end if;
 -- C2/C4: congelar evidência e ausência de contraindicações até o commit.
 -- Candidato conservador: NOWAIT recusa contenção, sem elevar timeout.
 -- A granularidade destes locks ainda deve passar concorrência entre lojas.
 if campo_concessao in ('aplicacao:individual','campo:descricao_curta','campo:descricao_longa') then
  lock table public.produto_aplicacoes,public.produto_enriquecimento in share row exclusive mode nowait;
  lock table public.fontes,public.produto_codigos,public.marcas,public.produto_bula,public.peca_contraindicacoes,public.pecas_ref,public.produto_pecas_ref in share mode nowait;
  if campo_concessao='aplicacao:individual' then
   evidencia:=private.meta_aplicacao_evidencia(p_loja,produto,p_tarefa,p_tentativa,p_dono,p_args);
   if evidencia->>'estado' is distinct from 'evidencia_estruturada_a_confirmar' then return evidencia;end if;
   if evidencia->>'marca_id' is null or p_args->>'p_tipo_codigo' is distinct from 'oem' then
    return jsonb_build_object('erro','Aplicação exige marca aprovada e OEM conferido para persistir.');
   end if;
   if exists(select 1 from unnest(array['p_marca','p_modelo','p_versao','p_motorizacao','p_codigo']) k where length(p_args->>k)>120 or p_args->>k~'[[:cntrl:]]') then
    return jsonb_build_object('erro','atributo_individual_invalido');
   end if;
   select t.mcp_autorizado_por into consentidor from public.enriquecimento_tarefas t where t.loja_id=p_loja and t.id=p_tarefa and t.produto_id=produto;
  else
   begin valor_descricao:=(p_args->>'p_valor')::jsonb; exception when invalid_text_representation then return jsonb_build_object('erro','descricao_invalida');end;
   if jsonb_typeof(valor_descricao) is distinct from 'string' or not private.meta_descricao_fiel(p_loja,produto,p_args->>'p_campo',valor_descricao#>>'{}',p_args->>'p_fonte') then
    return jsonb_build_object('erro','descricao_sem_fato_aprovado');
   end if;
  end if;
 end if;
 -- Revalidação após os locks de evidência, antes de qualquer gravação.
 if private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,produto,campo_concessao) is null then
  return jsonb_build_object('erro','Concessão expirou ou foi revogada.');
 end if;
 -- Idempotência C2: compara recibo canônico, não hash fornecido pelo agente.
 -- Revalidação de concessão, evidência e identidade já ocorreu acima.
 if p_operacao='aplicacao_propor' then
  v_recibo:=jsonb_build_object('produto_id',produto,'tentativa',p_tentativa,'agente',p_dono,'fonte_id',evidencia->'fonte_id',
    'marca',p_args->'p_marca','modelo',p_args->'p_modelo','versao',p_args->'p_versao','motor',p_args->'p_motorizacao',
    'tipo_ano',p_args->'p_tipo_ano','ano_inicial',p_args->'p_ano_inicial','ano_final',p_args->'p_ano_final',
    'em_producao',p_args->'p_em_producao','regime',p_args->'p_regime','mercado',p_args->'p_mercado',
    'codigo_oem',evidencia->'codigo','base',p_args->'p_base','fonte_data',p_args->'p_fonte_data','localizador',p_args->'p_fonte','confianca_solicitada',p_args->'p_confianca');
  select count(*) into v_recibos from public.agente_chamadas_ferramenta h
   where h.loja_id=p_loja and h.tarefa_id=p_tarefa and h.ferramenta='conecta.aplicacao.evidencia'
   and h.decisao='permitida' and h.entrada=v_recibo;
  if v_recibos>1 then return jsonb_build_object('erro','recibos_duplicados_revisao');end if;
  if v_recibos=1 then
   select (h.saida->>'aplicacao_id')::uuid into v_id_anterior from public.agente_chamadas_ferramenta h
    where h.loja_id=p_loja and h.tarefa_id=p_tarefa and h.ferramenta='conecta.aplicacao.evidencia'
    and h.decisao='permitida' and h.entrada=v_recibo;
   if exists(select 1 from public.produto_aplicacoes x where x.id=v_id_anterior
    and x.loja_id=p_loja and x.produto_id=produto and x.mcp_tarefa_id=p_tarefa and x.mcp_tentativa=p_tentativa and x.mcp_agente=p_dono
    and x.status='a_confirmar' and x.pagina_indexavel=false
    and x.marca_veiculo_id=(evidencia->>'marca_id')::uuid and x.modelo=p_args->>'p_modelo' and x.motorizacao=p_args->>'p_motorizacao'
    and x.ano_inicial=(p_args->>'p_ano_inicial')::int and x.ano_final is not distinct from (p_args->>'p_ano_final')::int
    and x.codigo_oem=evidencia->>'codigo' and x.fonte=p_args->>'p_fonte'
    and x.confianca=round((evidencia->>'confianca_maxima')::numeric,2)) then
    return jsonb_build_object('ok',true,'gravadas',0,'repetida',true,'aplicacao_id',v_id_anterior);
   end if;
   return jsonb_build_object('erro','recibo_ou_aplicacao_divergente_revisao');
  end if;
  -- A projeção existente não distingue versão/mercado; não duplicar a mesma
  -- linha visível por mudança de evidência, tentativa ou versão sem revisão.
  if exists(select 1 from public.produto_aplicacoes x where x.loja_id=p_loja and x.produto_id=produto
   and x.marca_veiculo_id=(evidencia->>'marca_id')::uuid and lower(btrim(x.modelo))=lower(btrim(p_args->>'p_modelo'))
   and lower(btrim(x.motorizacao))=lower(btrim(p_args->>'p_motorizacao'))
   and x.ano_inicial=(p_args->>'p_ano_inicial')::int and x.ano_final is not distinct from (p_args->>'p_ano_final')::int
   and upper(btrim(x.codigo_oem))=upper(btrim(evidencia->>'codigo'))) then
   return jsonb_build_object('erro','aplicacao_existente_revisao_de_evidencia');
  end if;
 end if;
 begin -- subtransação: nenhuma linha pode sobreviver sem atribuição
 perform set_config('conecta.mcp_proposta',jsonb_build_object('loja',p_loja,'produto',produto,'tarefa',p_tarefa,'tentativa',p_tentativa,'agente',p_dono)::text,true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 case p_operacao
 when 'enriquecimento_propor' then
  perform public.enriquecimento_propor(p_loja,produto,p_args->>'p_campo',(p_args->>'p_valor')::jsonb,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'codigo_propor' then
  perform public.codigo_propor(p_loja,produto,p_args->>'p_tipo',p_args->>'p_valor',p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'aplicacao_propor' then
  -- Grava aplicação pendente e recibo estruturado no histórico imutável existente.
  -- Nenhum metadado privado novo na tabela com projeção pública.
  insert into public.produto_aplicacoes(loja_id,produto_id,marca_veiculo_id,modelo,motorizacao,ano_inicial,ano_final,codigo_oem,fonte,coletado_em,confianca,status)
  values(p_loja,produto,(evidencia->>'marca_id')::uuid,p_args->>'p_modelo',p_args->>'p_motorizacao',(p_args->>'p_ano_inicial')::int,(p_args->>'p_ano_final')::int,evidencia->>'codigo',p_args->>'p_fonte',clock_timestamp(),(evidencia->>'confianca_maxima')::numeric,'a_confirmar')
  returning id into aplicacao_id;
  perform public.agente_chamada_registrar(p_loja,'gateway_mcp',null,p_tarefa,consentidor,
   case when split_part(p_dono,':',1)='mcp' then split_part(p_dono,':',2)::uuid else null end,
   'conecta.aplicacao.evidencia',null,'permitida','Recibo de proposta pendente; não homologada',
   v_recibo,
   jsonb_build_object('aplicacao_id',aplicacao_id,'status','a_confirmar','confronto_fisico',evidencia->'confronto_fisico',
    'confianca_maxima',evidencia->'confianca_maxima','finalidade_fonte',evidencia->'finalidade_fonte','fonte_conteudo_verificado',false,'aprovacao_automatica',false),null);
 when 'imagem_propor' then
  if coalesce(p_args->>'p_url','') not like 'https://%' or coalesce(p_args->>'p_pagina','') not like 'https://%'
    or p_args->>'p_url'=p_args->>'p_pagina' or nullif(btrim(p_args->>'p_origem'),'') is null then
   raise exception 'Imagem exige página de origem distinta e HTTPS' using errcode='22023';
  end if;
  if coalesce(p_args->>'p_sha256','') !~ '^[0-9a-f]{64}$' or coalesce(p_args->>'p_mime','') not in ('image/png','image/jpeg','image/webp')
   or coalesce((p_args->>'p_bytes')::int,0) not between 1 and 8388608
   or coalesce((p_args->>'p_largura')::int,0) not between 1 and 12000
   or coalesce((p_args->>'p_altura')::int,0) not between 1 and 12000 then raise exception 'Original não conferido' using errcode='22023'; end if;
  insert into public.produto_imagens(loja_id,produto_id,url,tipo,origem,cruzamento_tipo,cruzamento_valor,url_original,aprovada,ordem,largura_px,altura_px,arquivo_original_sha256,arquivo_original_bytes,arquivo_original_mime)
  values(p_loja,produto,p_args->>'p_url','ilustrativa',p_args->>'p_origem','sku',sku_atual,p_args->>'p_pagina',false,
   coalesce((select max(ordem)+1 from public.produto_imagens where produto_id=produto and loja_id=p_loja),0),(p_args->>'p_largura')::int,(p_args->>'p_altura')::int,p_args->>'p_sha256',(p_args->>'p_bytes')::int,p_args->>'p_mime')
  returning id into midia;
 when 'bula_propor' then
  -- Serializa inclusive criação concorrente; nunca sobrescrever bula aprovada.
  lock table public.produto_bula in share row exclusive mode;
  resultado:=public.bula_propor(p_loja,produto,p_args->'p_medidas',array(select jsonb_array_elements_text(coalesce(p_args->'p_contra','[]'::jsonb))),p_args->>'p_fonte');
  if resultado->>'ok' is distinct from 'true' then
   perform set_config('conecta.mcp_proposta','',true); perform set_config('conecta.mcp_gravacoes','0',true);
   return resultado;
  end if;
 when 'midia_privada_propor' then
  if split_part(p_dono,':',1)='mcp' then
   select criada_por into autor from public.loja_mcp_chaves where id=split_part(p_dono,':',2)::uuid and loja_id=p_loja;
  else
   select usuario_id into autor from public.pair_sessoes where id=split_part(p_dono,':',2)::uuid and loja_id=p_loja;
  end if;
  caminho:=p_args->>'p_storage_path';
  if autor is null or caminho is null or caminho !~ ('^mcp-midias/'||p_loja::text||'/[0-9a-f-]{36}[.](png|jpg|webp)$')
    or nullif(btrim(p_args->>'p_origem'),'') is null
    or (case p_args->>'p_mime' when 'image/png' then right(caminho,4)='.png' when 'image/jpeg' then right(caminho,4)='.jpg' when 'image/webp' then right(caminho,5)='.webp' else false end) is distinct from true
  then raise exception 'Identidade de mídia inválida' using errcode='22023'; end if;
  if (p_args->>'p_finalidade')='banner' and (p_args->>'p_modo') is distinct from 'institucional' then
   if (p_args->>'p_modo') is distinct from 'por_veiculo' then raise exception 'Modo do banner inválido' using errcode='22023'; end if;
   perform 1 from public.produto_aplicacoes where id=(p_args->>'p_aplicacao_id')::uuid and loja_id=p_loja and produto_id=produto
     and status='aprovado' and pagina_indexavel=true and nullif(pagina_slug,'') is not null for share;
   if not found then raise exception 'Aplicação do banner não aprovada' using errcode='22023'; end if;
  elsif p_args->>'p_aplicacao_id' is not null then raise exception 'Vínculo de aplicação indevido' using errcode='22023';
  end if;
  -- A Edge Function envia metadados do arquivo já verificado e armazenado.
  insert into public.conecta_midia_pendentes(loja_id,produto_id,criado_por,sku,finalidade,status,aplicacao_id,titulo,origem,direitos_declarados,nome_arquivo,storage_bucket,storage_path,sha256,mime,tamanho_bytes,largura_px,altura_px)
  values(p_loja,produto,autor,sku_atual,p_args->>'p_finalidade','a_confirmar',(p_args->>'p_aplicacao_id')::uuid,p_args->>'p_titulo',p_args->>'p_origem',coalesce(p_args->>'p_direitos','a_confirmar'),p_args->>'p_nome_arquivo','agente-anexos',caminho,p_args->>'p_sha256',p_args->>'p_mime',(p_args->>'p_bytes')::int,(p_args->>'p_largura')::int,(p_args->>'p_altura')::int)
  returning id into midia;
 else raise exception 'Operação não autorizada' using errcode='42501';
 end case;
 n:=current_setting('conecta.mcp_gravacoes')::int;
 perform set_config('conecta.mcp_proposta','',true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 if n=0 then raise exception 'Nenhuma proposta atribuída' using errcode='PZ001'; end if;
 return jsonb_build_object('ok',true,'gravadas',n,'midia_id',midia)||case when aplicacao_id is null then '{}'::jsonb else jsonb_build_object('aplicacao_id',aplicacao_id) end;
 exception when sqlstate 'PZ001' then
  perform set_config('conecta.mcp_proposta','',true); perform set_config('conecta.mcp_gravacoes','0',true);
  return jsonb_build_object('erro','Nenhuma proposta nova atribuída; operação revertida.');
 end;
end $$;


-- Origem: APLICACAO_EVIDENCIA_META_581.sql
-- Nano EPC: C2/C3 estruturados, candidato somente em transação de CI.
-- Depende de mcp_fonte_valida do candidato de concessões.
-- Não concede autoridade, não insere aplicação, não prova que a fonte afirma os dados.
-- O chamador futuro deve validar a reserva e escopo canônicos e revalidar antes de persistir.
create function private.meta_aplicacao_evidencia(p_loja uuid,p_produto uuid,p_tarefa uuid,p_tentativa int,p_agente text,p_args jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare f public.fontes%rowtype; ini int; fim int; data_fonte date; v_codigo text; v_tipo_codigo text;
 motor text; atributo record; esperado text; lido text; leituras text[]; campos_conferidos text[]:='{}'; conf numeric; marca_id uuid; finalidade jsonb; canal text;
begin
 if jsonb_typeof(p_args) is distinct from 'object' or p_loja is null or p_produto is null or p_tarefa is null or p_tentativa is null or p_tentativa not between 1 and 3 or p_agente is null
 or not exists(select 1 from public.produtos p where p.loja_id=p_loja and p.id=p_produto and p.situacao='A')
 or not exists(select 1 from public.enriquecimento_tarefas t where t.loja_id=p_loja and t.produto_id=p_produto and t.id=p_tarefa and t.tentativas=p_tentativa and t.lease_por=p_agente and t.status='reivindicada' and t.lease_ate>clock_timestamp()) then
  return jsonb_build_object('erro','identidade_ou_tentativa_invalida');
 end if;
 if exists(select 1 from unnest(array['p_marca','p_modelo','p_versao','p_motorizacao','p_codigo','p_tipo_codigo','p_tipo_ano','p_base','p_fonte_id','p_fonte','p_fonte_data','p_mercado','p_regime']) k where jsonb_typeof(p_args->k) is distinct from 'string' or nullif(btrim(p_args->>k),'') is null) then
  return jsonb_build_object('erro','aplicacao_individual_incompleta');
 end if;
 if p_args->>'p_mercado'<>'BR' or p_args->>'p_tipo_ano' not in ('importacao_brasil','comercializacao_brasil','ano_modelo_crlv','fabricacao')
 or p_args->>'p_regime' not in ('importado','ckd','skd','nacional')
 or p_args->>'p_base' not in ('versao_do_veiculo','cruzamento_codigo_oem')
 or p_args->>'p_tipo_codigo' not in ('oem','fabricante') then return jsonb_build_object('erro','mercado_ou_base_invalida');end if;
 if concat_ws(' ',p_args->>'p_marca',p_args->>'p_modelo',p_args->>'p_versao',p_args->>'p_motorizacao')~*'([/;,+]|[[:space:]](e|ou|and)[[:space:]])' then
  return jsonb_build_object('erro','aplicacao_nao_individual');
 end if;
 select * into f from public.fontes where id::text=lower(p_args->>'p_fonte_id');
 if not found or f.tipo not in ('catalogo_montadora','epc','doc_fabricante_componente','boletim_servico','homologacao')
 or upper(btrim(coalesce(f.mercado,'')))<>'BR' or not private.mcp_fonte_valida(p_args->>'p_fonte')
 or ((p_args->>'p_fonte') is distinct from f.url and (p_args->>'p_fonte') is distinct from f.documento) then
  return jsonb_build_object('erro','fonte_primaria_br_invalida');
 end if;
 -- P1 consultivo no fluxo C2 efetivo. Canal derivado do cadastro, não do agente.
 -- Homologação regulatória não equivale a aplicação técnica. Preservar o gate
 -- existente e registrar explicitamente ausência de classificação técnica.
 canal:=case f.tipo when 'doc_fabricante_componente' then 'fabricante'
  when 'epc' then 'epc_oem' when 'catalogo_montadora' then 'epc_oem'
  when 'boletim_servico' then 'epc_oem' else null end;
 if canal is not null then
  finalidade:=private.meta_fonte_finalidade_br(f.id,canal,'aplicacao_peca',p_args->>'p_fonte');
  if finalidade->>'estado' is distinct from 'classificacao_a_confirmar'
   or finalidade->>'categoria' is distinct from 'tecnica_a_atestar'
   or finalidade->>'prova_aplicacao' is distinct from 'false'
   or finalidade->>'homologada' is distinct from 'false' then
   return jsonb_build_object('erro','finalidade_fonte_nao_conferida');
  end if;
 else
  finalidade:=jsonb_build_object('estado','finalidade_tecnica_nao_classificada','fonte_id',f.id,
   'tipo_registrado',f.tipo,'prova_aplicacao',false,'homologada',false,'conteudo_verificado',false,'aprovacao_automatica',false);
 end if;
 if p_args ? 'p_em_producao' and jsonb_typeof(p_args->'p_em_producao') is distinct from 'boolean' then
  return jsonb_build_object('erro','anos_data_ou_confianca_invalidos');
 end if;
 if jsonb_typeof(p_args->'p_ano_inicial') is distinct from 'number' or (p_args->>'p_ano_inicial') !~ '^[0-9]{4}$'
 or (p_args->>'p_ano_final' is not null and (jsonb_typeof(p_args->'p_ano_final') is distinct from 'number' or (p_args->>'p_ano_final') !~ '^[0-9]{4}$'))
 or (p_args->>'p_ano_final' is null and p_args->'p_em_producao' is distinct from 'true'::jsonb)
 or (p_args->>'p_fonte_data') !~ '^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(p_args->'p_confianca') is distinct from 'number' then
  return jsonb_build_object('erro','anos_data_ou_confianca_invalidos');
 end if;
 begin
  ini:=(p_args->>'p_ano_inicial')::int; fim:=(p_args->>'p_ano_final')::int; data_fonte:=(p_args->>'p_fonte_data')::date; conf:=(p_args->>'p_confianca')::numeric;
 exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then
  return jsonb_build_object('erro','anos_data_ou_confianca_invalidos');
 end;
 if ini not between 1950 and least(2100,extract(year from current_date)::int+1)
 or (fim is not null and fim not between ini and least(2100,extract(year from current_date)::int+1))
 or data_fonte>current_date or (f.publicada_em is not null and data_fonte<f.publicada_em)
 or conf not between 0 and 1 then return jsonb_build_object('erro','anos_data_ou_confianca_invalidos');end if;
 v_codigo:=btrim(p_args->>'p_codigo'); v_tipo_codigo:=p_args->>'p_tipo_codigo';
 if not exists(select 1 from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=p_produto and c.tipo=v_tipo_codigo
  and upper(btrim(c.valor))=upper(v_codigo) and private.mcp_fonte_valida(c.fonte)
  and (c.status='aprovado' or (c.status='a_confirmar' and c.mcp_tarefa_id=p_tarefa and c.mcp_tentativa=p_tentativa and c.mcp_agente=p_agente))) then
  return jsonb_build_object('erro','sem_codigo_conferido');
 end if;
 -- C3 conservador: alerta aprovado no SKU ou peça de referência vinculada é bloqueio.
 if exists(select 1 from public.produto_bula b where b.loja_id=p_loja and b.produto_id=p_produto and b.status='aprovada' and cardinality(b.contraindicacoes)>0)
 or exists(select 1 from public.produto_aplicacoes a where a.loja_id=p_loja and a.produto_id=p_produto and a.status='aprovado' and nullif(btrim(a.contraindicacao),'') is not null)
 or exists(select 1 from public.peca_contraindicacoes c join public.pecas_ref r on r.id=c.peca_id
   where c.status='aprovado' and r.status='aprovado' and (
   exists(select 1 from public.produto_pecas_ref pp where pp.loja_id=p_loja and pp.produto_id=p_produto and pp.peca_id=r.id and pp.status='aprovado')
   or (upper(btrim(r.codigo))=upper(v_codigo))
   or exists(select 1 from public.produto_codigos k where k.loja_id=p_loja and k.produto_id=p_produto and k.status='aprovado' and k.tipo in ('oem','fabricante') and upper(btrim(k.valor))=upper(btrim(r.codigo))))) then
  return jsonb_build_object('erro','contraindicacao_revisao');
 end if;
 motor:=upper(concat_ws(' ',p_args->>'p_motorizacao',p_args->>'p_versao'));
 for atributo in select e.campo,e.valor#>>'{}' as valor from public.produto_enriquecimento e where e.loja_id=p_loja and e.produto_id=p_produto and e.status='aprovado' and e.campo in ('espec:codigo_motor','espec:valvulas','espec:norma_euro') loop
  esperado:=upper(btrim(atributo.valor));
  select array_agg(distinct m[1]) into leituras from regexp_matches(motor,case atributo.campo
   when 'espec:codigo_motor' then '\m([A-Z][0-9][A-Z0-9]{2,5})\M'
   when 'espec:valvulas' then '\m(8|12|16|20|24|32)[[:space:]]*(?:V\M|V[ÁA]LVULAS\M)'
   else '\mEURO[[:space:]]*([1-9])\M' end,'g') as m;
  if coalesce(cardinality(leituras),0)<>1 then return jsonb_build_object('erro','confronto_fisico_incompleto_ou_ambiguo','campo',atributo.campo);end if;
  lido:=leituras[1];
  if atributo.campo<>'espec:codigo_motor' then esperado:=regexp_replace(esperado,'[^0-9]','','g');end if;
  if nullif(esperado,'') is null or lido is null then return jsonb_build_object('erro','confronto_fisico_incompleto');end if;
  if esperado<>lido then return jsonb_build_object('erro','divergencia_fisica','campo',atributo.campo);end if;
  if not (atributo.campo=any(campos_conferidos)) then campos_conferidos:=array_append(campos_conferidos,atributo.campo);end if;
 end loop;
 select b.id into marca_id from public.marcas b where b.loja_id=p_loja and b.tipo='veiculo' and b.status='aprovado' and lower(btrim(b.nome))=lower(btrim(p_args->>'p_marca')) limit 1;
 -- Marca ausente fica em revisão; não criar marca nem nova aplicação automaticamente.
 return jsonb_build_object('estado','evidencia_estruturada_a_confirmar','fonte_id',f.id,'marca_id',marca_id,'mercado','BR','codigo',v_codigo,
  'confronto_fisico',case when cardinality(campos_conferidos)=3 then 'coerente_nos_atributos' else 'indeterminado' end,
  'confianca_maxima',least(conf,case when cardinality(campos_conferidos)=3 then 0.7 else 0.4 end),
  'finalidade_fonte',finalidade,'fonte_conteudo_verificado',false,'aprovacao_automatica',false,'persistencia_autorizada',false);
end $$;
revoke all on function private.meta_aplicacao_evidencia(uuid,uuid,uuid,int,text,jsonb) from public,anon,authenticated;
grant execute on function private.meta_aplicacao_evidencia(uuid,uuid,uuid,int,text,jsonb) to service_role;

-- C4: descrições determinísticas derivadas de fatos já aprovados no SKU.
-- Não autoriza originalidade, equivalência, aplicação ou texto comercial.
-- Aplicações só poderão fundamentar descrição após persistência estruturada aprovada.
create function private.meta_descricao_fiel(p_loja uuid,p_produto uuid,p_campo text,p_texto text,p_fonte text)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(
  p_campo in ('descricao_curta','descricao_longa')
  and length(btrim(p_texto)) between 1 and 4000
  and p_texto !~* '(original|genu[ií]n|homologad|certificad)'
  and private.mcp_fonte_valida(p_fonte)
  and exists(select 1 from public.produtos p where p.loja_id=p_loja and p.id=p_produto and p.situacao='A')
  and not exists(select 1 from public.produto_bula b where b.loja_id=p_loja and b.produto_id=p_produto and b.status='aprovada' and cardinality(b.contraindicacoes)>0)
  and not exists(select 1 from public.produto_aplicacoes a where a.loja_id=p_loja and a.produto_id=p_produto and a.status='aprovado' and nullif(btrim(a.contraindicacao),'') is not null)
  and not exists(select 1 from public.peca_contraindicacoes c join public.pecas_ref r on r.id=c.peca_id
   where c.status='aprovado' and r.status='aprovado' and (
    exists(select 1 from public.produto_pecas_ref pp where pp.loja_id=p_loja and pp.produto_id=p_produto and pp.peca_id=r.id and pp.status='aprovado')
    or exists(select 1 from public.produto_codigos k where k.loja_id=p_loja and k.produto_id=p_produto and k.status='aprovado' and k.tipo in ('oem','fabricante') and upper(btrim(k.valor))=upper(btrim(r.codigo)))))
  and (
   exists(select 1 from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=p_produto and c.status='aprovado'
    and c.tipo in ('oem','fabricante') and c.fonte=p_fonte
    and p_texto=case c.tipo when 'oem' then 'Código OEM: ' else 'Código fabricante: ' end||c.valor||'.')
   or exists(select 1 from public.produto_enriquecimento e where e.loja_id=p_loja and e.produto_id=p_produto and e.status='aprovado' and e.fonte=p_fonte
    and ((e.campo='peso_kg' and (e.valor#>>'{}')~'^[0-9]+(\.[0-9]+)?$' and p_texto='Peso: '||(e.valor#>>'{}')||' kg.')
      or (e.campo='marca_peca' and p_texto='Marca da peça: '||(e.valor#>>'{}')||'.')))
  ),false);
$$;
revoke all on function private.meta_descricao_fiel(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function private.meta_descricao_fiel(uuid,uuid,text,text,text) to service_role;

