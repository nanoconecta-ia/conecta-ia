\set ON_ERROR_STOP on
-- CI descartável após instalação explícita das minutas; nunca migration.
begin;
do $meta$declare f regprocedure; r text;begin
 if current_database()<>'conecta_teste' or current_user<>'postgres' then raise exception 'Banco CI obrigatório';end if;
 foreach f in array array[
 'nano_lifecycle_interno.meta_pre_gate_duas_fontes(uuid,uuid,uuid,bigint,integer,jsonb)'::regprocedure,
 'nano_lifecycle_interno.meta_fonte_global_tipo(uuid,uuid,uuid,bigint,integer,jsonb,uuid,text)'::regprocedure,
 'nano_lifecycle_interno.meta_pre_gate_fontes_vinculadas(uuid,uuid,uuid,bigint,integer,jsonb)'::regprocedure,
 'nano_lifecycle_interno.meta_cobertura_arestas(uuid,uuid,uuid,bigint,integer,uuid,jsonb)'::regprocedure,
 'nano_lifecycle_interno.meta_conferir_grafo_duas_fontes(uuid,uuid,uuid,bigint,integer,uuid,jsonb)'::regprocedure] loop
  foreach r in array array['anon','authenticated','service_role','nano_lifecycle_produtor'] loop
   if has_function_privilege(r,f,'EXECUTE') then raise exception 'Autoridade documental exposta: % %',r,f;end if;
  end loop;
  if not has_function_privilege('nano_lifecycle_auditoria',f,'EXECUTE') then raise exception 'Auditor sem acesso: %',f;end if;
 end loop;
 f:='nano_lifecycle_interno.meta_snapshot_arestas(uuid,uuid,jsonb,jsonb)'::regprocedure;
 if has_function_privilege('nano_lifecycle_auditoria',f,'EXECUTE') or has_function_privilege('service_role',f,'EXECUTE') then raise exception 'Snapshot interno exposto';end if;
 if exists(select 1 from pg_roles where rolname in ('nano_lifecycle_escritor','nano_lifecycle_gate_registrador') and (rolcanlogin or rolsuper or rolbypassrls)) then raise exception 'Papel interno privilegiado indevidamente';end if;
 raise notice 'ok META Lifecycle: minutas consultivas instaladas e ACL fechada';
end $meta$;
set local role nano_lifecycle_auditoria;
do $meta$declare r jsonb;begin
 if nano_lifecycle_interno.meta_pre_gate_duas_fontes(null,null,null,null,null,'[]'::jsonb) is distinct from false then raise exception 'Pré-gate aceitou ausência de evidência';end if;
 if nano_lifecycle_interno.meta_pre_gate_fontes_vinculadas(null,null,null,null,null,'[]'::jsonb) is distinct from false then raise exception 'Fonte vinculada sem evidência';end if;
 r:=nano_lifecycle_interno.meta_conferir_grafo_duas_fontes(null,null,null,null,null,null,'[]'::jsonb);
 if r->>'estado' is distinct from 'retida' or r->>'homologada' is distinct from 'false' then raise exception 'Grafo sem evidência aceito';end if;
 raise notice 'ok META Lifecycle: ausência documental retida sem homologação';
end $meta$;
reset role;
rollback;
