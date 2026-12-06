\set ON_ERROR_STOP on
-- MINUTA + prova transacional, somente PostgreSQL descartável.
-- Nenhuma operação Storage, nenhum arquivo real, nenhum novo publicador.
begin;
do $$begin
 if current_database()<>'conecta_teste' or current_user<>'postgres' then
  raise exception 'Exclusivo CI descartável';
 end if;
end$$;
create table private.meta_fonte_visual_ativo(
 loja_id uuid not null references public.lojas(id) on delete restrict,
 id uuid not null,
 original_sha256 text not null check(original_sha256 ~ '^[0-9a-f]{64}$'),
 bytes_original integer check(bytes_original between 1 and 5242880),
 constraint meta_fonte_download_bytes check(not licenca_download_original or bytes_original is not null),
 web_sha256 text check(web_sha256 ~ '^[0-9a-f]{64}$'),
 formato_web text check(formato_web='woff2'),
 bytes_web integer check(bytes_web between 1 and 5242880),
 bytes_validados boolean not null default false,
 licenca_web boolean not null default false,
 licenca_download_original boolean not null default false,
 referencia_licenca text not null check(length(btrim(referencia_licenca)) between 1 and 2048),
 registrado_por uuid not null,
 registrado_em timestamptz not null default clock_timestamp(),
 primary key(loja_id,id),
 check((not licenca_web or (bytes_validados and web_sha256 is not null and formato_web='woff2' and bytes_web is not null)) is true)
);
create table private.meta_fonte_visual_manifesto(
 loja_id uuid not null,
 versao_layout uuid not null,
 ativo_id uuid not null,
 papel text not null check(papel in ('titulo','corpo','tecnico')),
 peso integer not null check(peso between 100 and 900),
 estilo text not null check(estilo in ('normal','italic')),
 registrado_por uuid not null,
 registrado_em timestamptz not null default clock_timestamp(),
 primary key(loja_id,versao_layout,papel,peso,estilo),
 foreign key(loja_id,versao_layout) references public.loja_layout_versoes(loja_id,id) on delete restrict,
 foreign key(loja_id,ativo_id) references private.meta_fonte_visual_ativo(loja_id,id) on delete restrict
);
create table private.meta_fonte_visual_revogacao(
 loja_id uuid not null, ativo_id uuid not null,
 revogado_por uuid not null, motivo text not null check(length(btrim(motivo)) between 1 and 2048),
 revogado_em timestamptz not null default clock_timestamp(),
 primary key(loja_id,ativo_id),
 foreign key(loja_id,ativo_id) references private.meta_fonte_visual_ativo(loja_id,id) on delete restrict
);
alter table private.meta_fonte_visual_ativo enable row level security;
alter table private.meta_fonte_visual_manifesto enable row level security;
alter table private.meta_fonte_visual_revogacao enable row level security;
revoke all on private.meta_fonte_visual_ativo,private.meta_fonte_visual_manifesto,private.meta_fonte_visual_revogacao from public,anon,authenticated,service_role;
-- Só leitura do backend para a futura projeção. Não habilitar nenhum escritor de ativo.
grant select on private.meta_fonte_visual_ativo,private.meta_fonte_visual_manifesto,private.meta_fonte_visual_revogacao to service_role;
create function private.meta_fonte_visual_imutavel() returns trigger language plpgsql security invoker set search_path='' as $$
begin raise exception 'ativo ou manifesto histórico imutável' using errcode='42501';end$$;
create trigger meta_fonte_ativo_imutavel before update or delete on private.meta_fonte_visual_ativo for each row execute function private.meta_fonte_visual_imutavel();
create trigger meta_fonte_manifesto_imutavel before update or delete on private.meta_fonte_visual_manifesto for each row execute function private.meta_fonte_visual_imutavel();
create trigger meta_fonte_revogacao_imutavel before update or delete on private.meta_fonte_visual_revogacao for each row execute function private.meta_fonte_visual_imutavel();
create function private.meta_fonte_visual_vincular_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare aprovada timestamptz;
begin
 -- Serializa inclusão com a aprovação canônica, que atualiza a mesma linha.
 select aprovado_em into aprovada from public.loja_layout_versoes where loja_id=new.loja_id and id=new.versao_layout for update;
 if not found or aprovada is not null then raise exception 'manifesto exige nova versão em rascunho' using errcode='23514';end if;
 if not exists(select 1 from private.meta_fonte_visual_ativo a where a.loja_id=new.loja_id and a.id=new.ativo_id and a.bytes_validados and a.licenca_web)
 or exists(select 1 from private.meta_fonte_visual_revogacao r where r.loja_id=new.loja_id and r.ativo_id=new.ativo_id)
 then raise exception 'ativo não elegível para web' using errcode='23514';end if;
 return new;
end$$;
create trigger meta_fonte_manifesto_guard before insert on private.meta_fonte_visual_manifesto for each row execute function private.meta_fonte_visual_vincular_guard();
revoke all on function private.meta_fonte_visual_imutavel(),private.meta_fonte_visual_vincular_guard() from public,anon,authenticated,service_role;
create function private.meta_fontes_visuais_publicadas(p_loja uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with conjunto as (
 select m.ativo_id,m.papel,m.peso,m.estilo,a.web_sha256,
 ((a.bytes_validados and a.licenca_web and a.web_sha256 is not null and a.formato_web='woff2' and a.bytes_web between 1 and 5242880 and r.ativo_id is null) is true) as elegivel
 from public.loja_layout_publicado p
 join public.lojas l on l.id=p.loja_id and l.ativa
 join public.loja_layout_versoes v on v.loja_id=p.loja_id and v.id=p.versao_id and v.aprovado_em is not null and v.aprovado_por is not null
 join private.meta_fonte_visual_manifesto m on m.loja_id=v.loja_id and m.versao_layout=v.id
 join private.meta_fonte_visual_ativo a on a.loja_id=m.loja_id and a.id=m.ativo_id
 left join private.meta_fonte_visual_revogacao r on r.loja_id=a.loja_id and r.ativo_id=a.id
 where p.loja_id=p_loja
 )
 select case when coalesce(bool_and(elegivel),false)
 then jsonb_agg(jsonb_build_object('ativoId',ativo_id,'sha256',web_sha256,'papel',papel,'peso',peso,'estilo',estilo) order by papel,peso,estilo)
 else '[]'::jsonb end from conjunto;
$$;
revoke all on function private.meta_fontes_visuais_publicadas(uuid) from public,anon,authenticated,service_role;
grant execute on function private.meta_fontes_visuais_publicadas(uuid) to service_role;

-- Decisão final de download: exclusivamente servidor, sem nova autoridade humana.
-- Usuário é derivado pelo futuro adaptador de sessão GoTrue, nunca do corpo do cliente.
-- Serializar decisão com revogação da mesma identidade. A função é INVOKER,
-- não amplia grants nem concede acesso a fontes/arquivos ao navegador ou MCP.
create function private.meta_fonte_visual_trava_revogacao() returns trigger
language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('meta_fonte_download:'||new.loja_id::text||':'||new.ativo_id::text,0));
 return new;
end$$;
create trigger meta_fonte_visual_revogacao_trava before insert on private.meta_fonte_visual_revogacao
 for each row execute function private.meta_fonte_visual_trava_revogacao();
revoke all on function private.meta_fonte_visual_trava_revogacao() from public,anon,authenticated,service_role;

create function private.meta_fonte_download_registrar(p_usuario uuid,p_loja uuid,p_ativo uuid,p_hash text,p_bytes integer)
returns boolean language plpgsql volatile security invoker set search_path='' set lock_timeout='3s' as $$
declare n integer;
begin
 if p_usuario is null or p_loja is null or p_ativo is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
 or p_bytes is null or p_bytes not between 1 and 5242880 then return false;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('meta_fonte_download:'||p_loja::text||':'||p_ativo::text,0));
 -- Travas de leitura impedem mudança do papel ou desativação da loja durante
 -- a decisão. Não adicionar grants caso o papel do backend não possa fazê-lo.
 perform 1 from public.lojas where id=p_loja and ativa for share;
 if not found then return false;end if;
 perform 1 from public.usuarios_loja where loja_id=p_loja and user_id=p_usuario and papel='lojista' for share;
 if not found then return false;end if;
 insert into public.auditoria(loja_id,user_id,acao,tabela,antes,depois,quando)
 select a.loja_id,p_usuario,'fonte_visual.download_original_autorizado','meta_fonte_visual_ativo',null,
 jsonb_build_object('ativo_id',a.id,'sha256',a.original_sha256,'bytes',a.bytes_original),clock_timestamp()
 from private.meta_fonte_visual_ativo a
 where a.loja_id=p_loja and a.id=p_ativo and a.original_sha256=p_hash and a.bytes_original=p_bytes
 and a.licenca_download_original
 and not exists(select 1 from private.meta_fonte_visual_revogacao r where r.loja_id=a.loja_id and r.ativo_id=a.id);
 get diagnostics n=row_count;
 return n=1;
end$$;
revoke all on function private.meta_fonte_download_registrar(uuid,uuid,uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function private.meta_fonte_download_registrar(uuid,uuid,uuid,text,integer) to service_role;

-- Fixtures: dois lojistas, mesmo ID de ativo local, originais e licenças distintos.
insert into public.lojas(id,nome,slug,ativa) values
 ('fa666100-0000-0000-0000-000000000001','Visual CI A','visual-ci-a',true),
 ('fa666100-0000-0000-0000-000000000002','Visual CI B','visual-ci-b',true);
insert into public.usuarios_loja(loja_id,user_id,papel) values
 ('fa666100-0000-0000-0000-000000000001','fa666100-0000-0000-0000-000000000003','lojista'),
 ('fa666100-0000-0000-0000-000000000002','fa666100-0000-0000-0000-000000000004','lojista');
insert into private.meta_fonte_visual_ativo(loja_id,id,original_sha256,web_sha256,formato_web,bytes_web,bytes_validados,licenca_web,licenca_download_original,referencia_licenca,registrado_por)
 values
 ('fa666100-0000-0000-0000-000000000001','fa666100-0000-0000-0000-000000000005',repeat('a',64),repeat('b',64),'woff2',1000,true,true,false,'LICENCA PRIVADA A','fa666100-0000-0000-0000-000000000003'),
 ('fa666100-0000-0000-0000-000000000002','fa666100-0000-0000-0000-000000000005',repeat('c',64),repeat('d',64),'woff2',1000,true,true,false,'LICENCA PRIVADA B','fa666100-0000-0000-0000-000000000004'),
 ('fa666100-0000-0000-0000-000000000001','fa666100-0000-0000-0000-000000000006',repeat('e',64),null,null,null,false,false,false,'SEM LICENCA WEB','fa666100-0000-0000-0000-000000000003');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"fa666100-0000-0000-0000-000000000003"}',true);
select set_config('meta.visual.v1',public.layout_salvar_versao_com_estilo('fa666100-0000-0000-0000-000000000001',array['banner','montadoras','taxonomia','catalogo','empresa'],6,'ma-display')::text,true);
select set_config('meta.visual.v2',public.layout_salvar_versao_com_estilo('fa666100-0000-0000-0000-000000000001',array['banner','montadoras','taxonomia','catalogo','empresa'],6,'moderna')::text,true);
reset role;
do $$declare l uuid:='fa666100-0000-0000-0000-000000000001'; a uuid:='fa666100-0000-0000-0000-000000000005'; u uuid:='fa666100-0000-0000-0000-000000000003'; v uuid:=current_setting('meta.visual.v1')::uuid;
begin
 insert into private.meta_fonte_visual_manifesto(loja_id,versao_layout,ativo_id,papel,peso,estilo,registrado_por) values(l,v,a,'titulo',700,'normal',u);
 begin
  insert into private.meta_fonte_visual_manifesto(loja_id,versao_layout,ativo_id,papel,peso,estilo,registrado_por) values(l,v,'fa666100-0000-0000-0000-000000000006','corpo',400,'normal',u);
  raise exception 'ativo sem licença aceito';
 exception when check_violation then null;end;
 begin
  insert into private.meta_fonte_visual_manifesto(loja_id,versao_layout,ativo_id,papel,peso,estilo,registrado_por) values('fa666100-0000-0000-0000-000000000002',v,a,'corpo',400,'normal',u);
  raise exception 'layout de outra loja aceito';
 exception when check_violation or foreign_key_violation then null;end;
 if private.meta_fontes_visuais_publicadas(l)<>'[]'::jsonb then raise exception 'rascunho projetado';end if;
end$$;
set local role authenticated;
do $$declare l uuid:='fa666100-0000-0000-0000-000000000001';v uuid:=current_setting('meta.visual.v1')::uuid;
begin
 perform public.layout_aprovar_versao(l,v);
 perform public.layout_publicar_versao(l,v);
end$$;
reset role;
set local role service_role;
do $$declare l uuid:='fa666100-0000-0000-0000-000000000001';j jsonb;
begin
 j:=private.meta_fontes_visuais_publicadas(l);
 if j is distinct from jsonb_build_array(jsonb_build_object('ativoId','fa666100-0000-0000-0000-000000000005','sha256',repeat('b',64),'papel','titulo','peso',700,'estilo','normal')) then raise exception 'projeção não mínima ou incorreta';end if;
 if private.meta_fontes_visuais_publicadas('fa666100-0000-0000-0000-000000000002')<>'[]'::jsonb then raise exception 'outra loja projetada sem layout';end if;
end$$;
reset role;
do $$declare l uuid:='fa666100-0000-0000-0000-000000000001';a uuid:='fa666100-0000-0000-0000-000000000005';u uuid:='fa666100-0000-0000-0000-000000000003';v uuid:=current_setting('meta.visual.v1')::uuid;
begin
 begin
  insert into private.meta_fonte_visual_manifesto(loja_id,versao_layout,ativo_id,papel,peso,estilo,registrado_por) values(l,v,a,'tecnico',400,'normal',u);
  raise exception 'manifesto aprovado alterado';
 exception when check_violation then null;end;
 begin
  update private.meta_fonte_visual_ativo set web_sha256=repeat('f',64) where loja_id=l and id=a;
  raise exception 'arquivo aprovado sobrescrito';
 exception when insufficient_privilege then null;end;
end$$;
set local role authenticated;
do $$declare l uuid:='fa666100-0000-0000-0000-000000000001';v uuid:=current_setting('meta.visual.v2')::uuid;
begin perform public.layout_aprovar_versao(l,v);perform public.layout_publicar_versao(l,v);end$$;
reset role;
do $$begin
 if private.meta_fontes_visuais_publicadas('fa666100-0000-0000-0000-000000000001')<>'[]'::jsonb then raise exception 'manifesto de versão anterior vazou';end if;
end$$;
set local role authenticated;
do $$begin perform public.layout_publicar_versao('fa666100-0000-0000-0000-000000000001',current_setting('meta.visual.v1')::uuid);end$$;
reset role;
do $$declare l uuid:='fa666100-0000-0000-0000-000000000001';a uuid:='fa666100-0000-0000-0000-000000000005';u uuid:='fa666100-0000-0000-0000-000000000003';r text;t text;
begin
 if jsonb_array_length(private.meta_fontes_visuais_publicadas(l))<>1 then raise exception 'restauração não recuperou revisão';end if;
 insert into private.meta_fonte_visual_revogacao(loja_id,ativo_id,revogado_por,motivo) values(l,a,u,'fixture revogada');
 if private.meta_fontes_visuais_publicadas(l)<>'[]'::jsonb then raise exception 'revogação não retida';end if;
 if (select count(*) from private.meta_fonte_visual_manifesto where loja_id=l)<>1 then raise exception 'histórico apagado';end if;
 foreach r in array array['anon','authenticated','service_role'] loop
  foreach t in array array['private.meta_fonte_visual_ativo','private.meta_fonte_visual_manifesto','private.meta_fonte_visual_revogacao'] loop
   if has_table_privilege(r,t,'INSERT,UPDATE,DELETE,TRUNCATE') or (r<>'service_role' and has_table_privilege(r,t,'SELECT')) then raise exception 'ACL excessiva: % %',r,t;end if;
  end loop;
  if r<>'service_role' and has_function_privilege(r,'private.meta_fontes_visuais_publicadas(uuid)','EXECUTE') then raise exception 'projeção interna exposta';end if;
 end loop;
 raise notice 'ok META tipografia: manifesto por loja/revisão, licença, rascunho, aprovação canônica, imutabilidade, rollback, revogação e ACL. FIXTURES SINTÉTICAS.';
end$$;
-- Auditoria persistida na tabela canônica (rollback somente no CI).
insert into private.meta_fonte_visual_ativo(loja_id,id,original_sha256,bytes_original,licenca_download_original,referencia_licenca,registrado_por)
 values ('fa666100-0000-0000-0000-000000000001','fa666100-0000-0000-0000-000000000007',repeat('f',64),128,true,'LICENCA ORIGINAL PRIVADA CI','fa666100-0000-0000-0000-000000000003');
set local role service_role;
do $$declare l uuid:='fa666100-0000-0000-0000-000000000001';b uuid:='fa666100-0000-0000-0000-000000000002';u uuid:='fa666100-0000-0000-0000-000000000003';outro uuid:='fa666100-0000-0000-0000-000000000004';a uuid:='fa666100-0000-0000-0000-000000000007';h text:=repeat('f',64);
begin
 if private.meta_fonte_download_registrar(outro,l,a,h,128)
 or private.meta_fonte_download_registrar(u,b,a,h,128)
 or private.meta_fonte_download_registrar(u,l,a,repeat('c',64),128)
 or private.meta_fonte_download_registrar(u,l,a,h,129)
 or private.meta_fonte_download_registrar(u,l,'fa666100-0000-0000-0000-000000000006',repeat('e',64),128)
 or private.meta_fonte_download_registrar(null,l,a,h,128)
 then raise exception 'download indevido registrado';end if;
 if (select count(*) from public.auditoria where acao='fonte_visual.download_original_autorizado' and loja_id=l)<>0 then raise exception 'recusa gerou autorização';end if;
 if private.meta_fonte_download_registrar(u,l,a,h,128) is distinct from true then raise exception 'download licenciado não registrado';end if;
 if (select count(*) from public.auditoria where loja_id=l and user_id=u and acao='fonte_visual.download_original_autorizado' and tabela='meta_fonte_visual_ativo' and antes is null and depois=jsonb_build_object('ativo_id',a,'sha256',h,'bytes',128))<>1 then raise exception 'recibo persistente ausente ou excessivo';end if;
end$$;
reset role;
-- Prova de recusa com papel revogado e restauração de papel.
update public.usuarios_loja set papel='editor' where loja_id='fa666100-0000-0000-0000-000000000001' and user_id='fa666100-0000-0000-0000-000000000003';
set local role service_role;
do $$begin
 if private.meta_fonte_download_registrar('fa666100-0000-0000-0000-000000000003','fa666100-0000-0000-0000-000000000001','fa666100-0000-0000-0000-000000000007',repeat('f',64),128) then raise exception 'editor autorizado';end if;
end$$;
reset role;
update public.usuarios_loja set papel='lojista' where loja_id='fa666100-0000-0000-0000-000000000001' and user_id='fa666100-0000-0000-0000-000000000003';
insert into private.meta_fonte_visual_revogacao(loja_id,ativo_id,revogado_por,motivo)
 values('fa666100-0000-0000-0000-000000000001','fa666100-0000-0000-0000-000000000007','fa666100-0000-0000-0000-000000000003','Revogação CI download');
set local role service_role;
do $$begin
 if private.meta_fonte_download_registrar('fa666100-0000-0000-0000-000000000003','fa666100-0000-0000-0000-000000000001','fa666100-0000-0000-0000-000000000007',repeat('f',64),128) then raise exception 'download revogado autorizado';end if;
 if (select count(*) from public.auditoria where acao='fonte_visual.download_original_autorizado' and loja_id='fa666100-0000-0000-0000-000000000001')<>1 then raise exception 'histórico alterado';end if;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"fa666100-0000-0000-0000-000000000004"}',true);
do $$begin
 if exists(select 1 from public.auditoria where acao='fonte_visual.download_original_autorizado' and loja_id='fa666100-0000-0000-0000-000000000001') then raise exception 'auditoria cruzada exposta';end if;
end$$;
reset role;
do $$begin
 if has_function_privilege('anon','private.meta_fonte_download_registrar(uuid,uuid,uuid,text,integer)','EXECUTE') or has_function_privilege('authenticated','private.meta_fonte_download_registrar(uuid,uuid,uuid,text,integer)','EXECUTE') then raise exception 'download interno exposto';end if;
 raise notice 'ok META fonte download: decisão e auditoria canônica, hash/tamanho/loja/papel/licença/revogação, ACL e RLS; metadados sintéticos.';
end$$;
rollback;
