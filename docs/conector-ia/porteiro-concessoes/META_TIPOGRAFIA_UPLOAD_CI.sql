-- MINUTA de laboratório, não migration. Instalada apenas pelo teste Storage local.
-- A autoridade continua public.lojas + public.usuarios_loja; auditoria existente.
-- Sem GRANT de escritor, sem RPC pública, sem SECURITY DEFINER.
begin;
do $$begin
 if current_database()<>'postgres' or current_user<>'postgres'
 or current_setting('meta.fontes_ci',true) is distinct from 'descartavel' then
  raise exception 'Exclusivo stack CI descartável';
 end if;
end$$;
create table private.meta_fonte_recebimento_licenca(
 loja_id uuid not null references public.lojas(id) on delete restrict,
 id uuid not null, documento_sha256 text not null check(documento_sha256 ~ '^[0-9a-f]{64}$'),
 receber_original boolean not null, registrado_por uuid not null,
 registrado_em timestamptz not null default clock_timestamp(),
 primary key(loja_id,id)
);
create table private.meta_fonte_recebimento_revogacao(
 loja_id uuid not null, licenca_id uuid not null, revogado_por uuid not null,
 revogado_em timestamptz not null default clock_timestamp(),
 primary key(loja_id,licenca_id),
 foreign key(loja_id,licenca_id) references private.meta_fonte_recebimento_licenca(loja_id,id) on delete restrict
);
create table private.meta_fonte_upload_reserva(
 loja_id uuid not null, ativo_id uuid not null, licenca_id uuid not null,
 documento_sha256 text not null check(documento_sha256 ~ '^[0-9a-f]{64}$'),
 original_sha256 text not null check(original_sha256 ~ '^[0-9a-f]{64}$'),
 bytes_original integer not null check(bytes_original between 1 and 5242880),
 formato text not null check(formato in ('ttf','otf','woff2')),
 registrado_por uuid not null, registrado_em timestamptz not null default clock_timestamp(),
 primary key(loja_id,ativo_id), unique(loja_id,original_sha256),
 foreign key(loja_id,licenca_id) references private.meta_fonte_recebimento_licenca(loja_id,id) on delete restrict
);
-- Confirmação append-only. Ausência da confirmação = intenção a reconciliar.
-- Não insere na tabela de ativos aprovados nem altera manifesto/publicação.
create table private.meta_fonte_upload_quarentena(
 loja_id uuid not null, ativo_id uuid not null, confirmado_por uuid not null,
 confirmado_em timestamptz not null default clock_timestamp(),
 primary key(loja_id,ativo_id),
 foreign key(loja_id,ativo_id) references private.meta_fonte_upload_reserva(loja_id,ativo_id) on delete restrict
);
alter table private.meta_fonte_recebimento_licenca enable row level security;
alter table private.meta_fonte_recebimento_revogacao enable row level security;
alter table private.meta_fonte_upload_reserva enable row level security;
alter table private.meta_fonte_upload_quarentena enable row level security;
revoke all on private.meta_fonte_recebimento_licenca,private.meta_fonte_recebimento_revogacao,private.meta_fonte_upload_reserva,private.meta_fonte_upload_quarentena from public,anon,authenticated,service_role;
create trigger meta_recebimento_licenca_imutavel before update or delete on private.meta_fonte_recebimento_licenca for each row execute function private.meta_fonte_visual_imutavel();
create trigger meta_recebimento_revogacao_imutavel before update or delete on private.meta_fonte_recebimento_revogacao for each row execute function private.meta_fonte_visual_imutavel();
create trigger meta_upload_reserva_imutavel before update or delete on private.meta_fonte_upload_reserva for each row execute function private.meta_fonte_visual_imutavel();
create trigger meta_upload_quarentena_imutavel before update or delete on private.meta_fonte_upload_quarentena for each row execute function private.meta_fonte_visual_imutavel();

create function private.meta_fonte_recebimento_travar(p_loja uuid,p_licenca uuid) returns void
language sql volatile security invoker set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('meta_fonte_recebimento:'||p_loja::text||':'||p_licenca::text,0))
$$;
create function private.meta_fonte_recebimento_revogar_guard() returns trigger
language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
begin
 perform private.meta_fonte_recebimento_travar(new.loja_id,new.licenca_id);
 return new;
end$$;
create trigger meta_recebimento_revogar_guard before insert on private.meta_fonte_recebimento_revogacao for each row execute function private.meta_fonte_recebimento_revogar_guard();

create function private.meta_fonte_recebimento_autorizado(p_usuario uuid,p_loja uuid,p_licenca uuid,p_doc text) returns boolean
language plpgsql volatile security invoker set search_path='' set lock_timeout='3s' as $$
begin
 if p_usuario is null or p_loja is null or p_licenca is null or p_doc is null or p_doc !~ '^[0-9a-f]{64}$' then return false;end if;
 perform private.meta_fonte_recebimento_travar(p_loja,p_licenca);
 perform 1 from public.lojas where id=p_loja and ativa for share;
 if not found then return false;end if;
 perform 1 from public.usuarios_loja where loja_id=p_loja and user_id=p_usuario and papel='lojista' for share;
 if not found then return false;end if;
 return exists(select 1 from private.meta_fonte_recebimento_licenca l where l.loja_id=p_loja and l.id=p_licenca and l.documento_sha256=p_doc and l.receber_original
 and not exists(select 1 from private.meta_fonte_recebimento_revogacao r where r.loja_id=l.loja_id and r.licenca_id=l.id));
end$$;

create function private.meta_fonte_upload_reservar(p_usuario uuid,p_loja uuid,p_ativo uuid,p_licenca uuid,p_doc text,p_hash text,p_bytes integer,p_formato text) returns text
language plpgsql volatile security invoker set search_path='' set lock_timeout='3s' as $$
declare n integer;
begin
 if p_ativo is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_bytes is null or p_bytes not between 1 and 5242880 or p_formato is null or p_formato not in ('ttf','otf','woff2') then return 'recusada';end if;
 if not private.meta_fonte_recebimento_autorizado(p_usuario,p_loja,p_licenca,p_doc) then return 'recusada';end if;
 insert into private.meta_fonte_upload_reserva(loja_id,ativo_id,licenca_id,documento_sha256,original_sha256,bytes_original,formato,registrado_por)
 values(p_loja,p_ativo,p_licenca,p_doc,p_hash,p_bytes,p_formato) on conflict do nothing;
 get diagnostics n=row_count;
 if n<>1 then return 'conflito';end if;
 insert into public.auditoria(loja_id,user_id,acao,tabela,antes,depois,quando)
 values(p_loja,p_usuario,'fonte_visual.upload_reservado','meta_fonte_upload_reserva',null,
 jsonb_build_object('ativo_id',p_ativo,'sha256',p_hash,'bytes',p_bytes),clock_timestamp());
 return 'reservada';
end$$;

-- O servidor deve ter relido e verificado o objeto real antes desta decisão.
-- Não se confia em hash, tamanho ou identidade informados pelo navegador.
create function private.meta_fonte_upload_confirmar(p_usuario uuid,p_loja uuid,p_ativo uuid,p_licenca uuid,p_doc text,p_hash text,p_bytes integer,p_formato text) returns boolean
language plpgsql volatile security invoker set search_path='' set lock_timeout='3s' as $$
declare n integer;
begin
 if not private.meta_fonte_recebimento_autorizado(p_usuario,p_loja,p_licenca,p_doc) then return false;end if;
 insert into private.meta_fonte_upload_quarentena(loja_id,ativo_id,confirmado_por)
 select r.loja_id,r.ativo_id,p_usuario from private.meta_fonte_upload_reserva r
 where r.loja_id=p_loja and r.ativo_id=p_ativo and r.licenca_id=p_licenca and r.documento_sha256=p_doc
 and r.original_sha256=p_hash and r.bytes_original=p_bytes and r.formato=p_formato and r.registrado_por=p_usuario
 on conflict do nothing;
 get diagnostics n=row_count;
 if n<>1 then return false;end if;
 insert into public.auditoria(loja_id,user_id,acao,tabela,antes,depois,quando)
 values(p_loja,p_usuario,'fonte_visual.upload_quarentena','meta_fonte_upload_quarentena',null,
 jsonb_build_object('ativo_id',p_ativo,'sha256',p_hash,'bytes',p_bytes),clock_timestamp());
 return true;
end$$;
revoke all on function private.meta_fonte_recebimento_travar(uuid,uuid),private.meta_fonte_recebimento_revogar_guard(),private.meta_fonte_recebimento_autorizado(uuid,uuid,uuid,text),private.meta_fonte_upload_reservar(uuid,uuid,uuid,uuid,text,text,integer,text),private.meta_fonte_upload_confirmar(uuid,uuid,uuid,uuid,text,text,integer,text) from public,anon,authenticated,service_role;
commit;
