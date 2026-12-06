-- META: ponte consultiva entre fonte documental privada e fonte global.
-- Somente CI descartável. Sem backfill, sem novas tabelas/autoridade de escrita.
-- Convenção explícita para novos vínculos: fonte documental.id = UUID canônico
-- de public.fontes.id. IDs legados textuais permanecem consultivos, não inferir.
-- CAT-131 e o registrador de conferências continuam inalterados.
begin;
create function nano_lifecycle_interno.meta_fonte_global_tipo(
 p_loja uuid,p_item uuid,p_execucao uuid,p_geracao bigint,p_versao integer,
 p_candidato jsonb,p_leitura uuid,p_hash text)
returns text language plpgsql stable security definer set search_path='' as $meta$
declare v_id uuid; v_tipo text;
begin
 if p_loja is null or p_item is null or p_execucao is null or p_geracao is null or p_versao is null
 or pg_has_role(session_user,'nano_lifecycle_gate_registrador','MEMBER')
 or nano_lifecycle_interno.nano_lifecycle_verificador_autorizado(p_loja,session_user::text) is distinct from true
 or coalesce(p_candidato->>'fonteId','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 or coalesce(p_hash,'') !~ '^[0-9a-f]{64}$' then return null;end if;
 -- A fronteira CAT existente confirma documento, hash, escopo e leitura.
 if nano_lifecycle_interno.nano_lifecycle_pre_gate(p_loja,p_item,p_execucao,p_geracao,p_versao,p_candidato,p_leitura,p_hash) is distinct from true then return null;end if;
 v_id:=(p_candidato->>'fonteId')::uuid;
 -- Usa apenas SELECT e RLS já concedidos ao registrador NOLOGIN existente.
 select f.tipo into v_tipo from public.fontes f where f.id=v_id
 and f.nano_documento_sha256=p_hash and f.mercado='BR'
 and f.tipo in ('epc','catalogo_montadora','doc_fabricante_componente');
 return v_tipo;
end $meta$;
alter function nano_lifecycle_interno.meta_fonte_global_tipo(uuid,uuid,uuid,bigint,integer,jsonb,uuid,text) owner to nano_lifecycle_gate_registrador;
revoke all on function nano_lifecycle_interno.meta_fonte_global_tipo(uuid,uuid,uuid,bigint,integer,jsonb,uuid,text) from public,anon,authenticated,service_role,nano_lifecycle_produtor,nano_lifecycle_auditoria;
grant execute on function nano_lifecycle_interno.meta_fonte_global_tipo(uuid,uuid,uuid,bigint,integer,jsonb,uuid,text) to nano_lifecycle_auditoria;
-- O invoker compõe o pré-gate duplo e a correspondência de tipo lida na
-- fonte documental autenticada. Nenhum conteúdo ou dado de outra loja sai.
create function nano_lifecycle_interno.meta_pre_gate_fontes_vinculadas(
 p_loja uuid,p_item uuid,p_execucao uuid,p_geracao bigint,p_versao integer,p_evidencias jsonb)
returns boolean language plpgsql stable security invoker set search_path='' as $meta$
declare e jsonb; c jsonb; f jsonb; v_tipo text;
begin
 if nano_lifecycle_interno.meta_pre_gate_duas_fontes(p_loja,p_item,p_execucao,p_geracao,p_versao,p_evidencias) is distinct from true then return false;end if;
 for e in select value from jsonb_array_elements(p_evidencias) loop
  c:=e->'candidato';
  f:=nano_lifecycle_interno.nano_lifecycle_ler_fonte(p_loja,c->>'fonteId');
  v_tipo:=nano_lifecycle_interno.meta_fonte_global_tipo(p_loja,p_item,p_execucao,p_geracao,p_versao,c,(e->>'leitura_id')::uuid,e->>'sha256');
  if (case f->>'tipo'
   when 'manual_montadora' then v_tipo in ('epc','catalogo_montadora')
   when 'catalogo_fabricante' then v_tipo='doc_fabricante_componente'
   else false end) is distinct from true then return false;end if;
 end loop;
 return true;
end $meta$;
revoke all on function nano_lifecycle_interno.meta_pre_gate_fontes_vinculadas(uuid,uuid,uuid,bigint,integer,jsonb) from public,anon,authenticated,service_role,nano_lifecycle_produtor,nano_lifecycle_auditoria;
grant execute on function nano_lifecycle_interno.meta_pre_gate_fontes_vinculadas(uuid,uuid,uuid,bigint,integer,jsonb) to nano_lifecycle_auditoria;
commit;
