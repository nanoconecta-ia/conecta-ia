-- Continuidade de navegação entre dispositivos. Nunca representa consentimento OAuth,
-- uma reserva ou uma autorização de executar. A versão é CAS (compare-and-swap).
create table private.mcp_contextos_dispositivos (
 loja_id uuid not null references public.lojas(id) on delete cascade,
 usuario_id uuid not null,
 tela text not null check(tela in ('fila','catalogo')),
 revisao bigint not null check(revisao>0),
 contexto jsonb,
 salvo_em timestamptz not null,
 expira_em timestamptz not null,
 primary key(loja_id,usuario_id,tela),
 check(contexto is null or (jsonb_typeof(contexto)='object' and octet_length(contexto::text)<=32768))
);
alter table private.mcp_contextos_dispositivos enable row level security;
revoke all on private.mcp_contextos_dispositivos from public,anon,authenticated,service_role;
-- Sem políticas diretas: acesso só pelas duas RPCs estreitas, com auth.uid()
-- obtido do JWT e vínculo de lojista ATUAL. Não há parâmetro de outro usuário.
create function public.mcp_contexto_dispositivo_ler(p_loja uuid,p_tela text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); r private.mcp_contextos_dispositivos;
begin
 if u is null or p_tela is null or p_tela not in ('fila','catalogo')
    or not private.administra_loja(p_loja,u)
    or not exists(select 1 from public.lojas where id=p_loja and ativa) then
  raise exception 'contexto_nao_autorizado' using errcode='42501';
 end if;
 select * into r from private.mcp_contextos_dispositivos where loja_id=p_loja and usuario_id=u and tela=p_tela;
 if not found then return jsonb_build_object('ok',true,'revisao',0,'contexto',null);end if;
 return jsonb_build_object('ok',true,'revisao',r.revisao,'contexto',
  case when r.expira_em>now() and r.contexto is not null then r.contexto||jsonb_build_object('versao',1,'salvoEm',floor(extract(epoch from r.salvo_em)*1000)::bigint) else null end);
end $$;

create function public.mcp_contexto_dispositivo_gravar(p_loja uuid,p_tela text,p_revisao bigint,p_contexto jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v jsonb; ids uuid[]; ficha uuid; t jsonb; n int; rev bigint; instante timestamptz:=now();
begin
 if u is null or p_tela is null or p_tela not in ('fila','catalogo')
    or not private.administra_loja(p_loja,u)
    or not exists(select 1 from public.lojas where id=p_loja and ativa) then
  raise exception 'contexto_nao_autorizado' using errcode='42501';
 end if;
 if p_revisao is null or p_revisao<0 or p_revisao>=9007199254740991 then raise exception 'revisao_invalida' using errcode='22023';end if;
 -- NULL apaga o conteúdo, conserva uma revisão de exclusão (não revive por escritor atrasado).
 if p_contexto is not null then
  if jsonb_typeof(p_contexto)<>'object' or octet_length(p_contexto::text)>32768 then raise exception 'contexto_invalido' using errcode='22023';end if;
  if (p_contexto-ARRAY['busca','filtro','modo','lote','produtos','ficha','tarefas'])<>'{}'::jsonb
   or not (p_contexto ?& ARRAY['busca','filtro','modo','lote','produtos','ficha','tarefas'])
   or jsonb_typeof(p_contexto->'busca')<>'string' or length(p_contexto->>'busca')>80
   or jsonb_typeof(p_contexto->'filtro')<>'string' or p_contexto->>'filtro' not in ('todos','sem_categoria','incompletos','inativos','sem_no')
   or jsonb_typeof(p_contexto->'modo')<>'string' or p_contexto->>'modo' not in ('texto','oem')
   or jsonb_typeof(p_contexto->'lote')<>'number' or p_contexto->>'lote' not in ('1','10','25','50')
   or jsonb_typeof(p_contexto->'produtos')<>'array' or jsonb_typeof(p_contexto->'tarefas')<>'array'
   or jsonb_typeof(p_contexto->'ficha') not in ('null','string') then raise exception 'contexto_invalido' using errcode='22023';end if;
  if jsonb_array_length(p_contexto->'produtos')>100 or jsonb_array_length(p_contexto->'tarefas')>101
   or exists(select 1 from jsonb_array_elements(p_contexto->'produtos') x where jsonb_typeof(x)<>'string')
   then raise exception 'contexto_invalido' using errcode='22023';end if;
  select coalesce(array_agg(distinct x::uuid),'{}'::uuid[]) into ids from jsonb_array_elements_text(p_contexto->'produtos') x;
  ficha:=(p_contexto->>'ficha')::uuid;
  if exists(select 1 from unnest(ids||case when ficha is null then '{}'::uuid[] else array[ficha] end) as x(id)
   where not exists(select 1 from public.produtos p where p.id=x.id and p.loja_id=p_loja)) then
   raise exception 'produto_fora_da_loja' using errcode='42501';
  end if;
  for t in select value from jsonb_array_elements(p_contexto->'tarefas') loop
   if jsonb_typeof(t)<>'object' or (t-ARRAY['produto','id'])<>'{}'::jsonb or not(t ?& ARRAY['produto','id'])
     or jsonb_typeof(t->'produto')<>'string' or jsonb_typeof(t->'id')<>'string' then raise exception 'tarefa_invalida' using errcode='22023';end if;
   if not exists(select 1 from public.enriquecimento_tarefas e where e.id=(t->>'id')::uuid and e.produto_id=(t->>'produto')::uuid and e.loja_id=p_loja
      and (e.produto_id=any(ids) or e.produto_id=ficha)) then raise exception 'tarefa_fora_do_contexto' using errcode='42501';end if;
  end loop;
  v:=jsonb_build_object('busca',p_contexto->>'busca','filtro',p_contexto->>'filtro','modo',p_contexto->>'modo','lote',(p_contexto->>'lote')::int,'produtos',to_jsonb(ids),'ficha',ficha,'tarefas',p_contexto->'tarefas');
 end if;
 if p_revisao=0 then
  insert into private.mcp_contextos_dispositivos(loja_id,usuario_id,tela,revisao,contexto,salvo_em,expira_em)
   values(p_loja,u,p_tela,1,v,instante,instante+interval '7 days') on conflict do nothing returning revisao into rev;
 else
  update private.mcp_contextos_dispositivos set revisao=revisao+1,contexto=v,salvo_em=instante,expira_em=instante+interval '7 days'
   where loja_id=p_loja and usuario_id=u and tela=p_tela and revisao=p_revisao returning revisao into rev;
 end if;
 if rev is null then return jsonb_build_object('ok',false,'motivo','conflito');end if;
 return jsonb_build_object('ok',true,'revisao',rev,'contexto',case when v is null then null else v||jsonb_build_object('versao',1,'salvoEm',floor(extract(epoch from instante)*1000)::bigint) end);
end $$;
revoke all on function public.mcp_contexto_dispositivo_ler(uuid,text),public.mcp_contexto_dispositivo_gravar(uuid,text,bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mcp_contexto_dispositivo_ler(uuid,text),public.mcp_contexto_dispositivo_gravar(uuid,text,bigint,jsonb) to authenticated;
-- Expiração impede leitura após sete dias. Limpeza física pode remover apenas o
-- conteúdo vencido (preservando a revisão/tombstone); não apagar a linha.
