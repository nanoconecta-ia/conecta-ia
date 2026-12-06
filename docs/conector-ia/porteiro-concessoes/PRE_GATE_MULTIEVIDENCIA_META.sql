-- META: composição consultiva do pré-gate documental CAT existente.
-- Exclusivamente CI descartável. Não instala migration, não autoriza proposta,
-- não escreve recibo, não altera papel nem privilégios dos objetos existentes.
-- Duas fontes primárias sobre o MESMO fato e escopo, no mesmo snapshot.
-- B2B/B2C são corroboradores fora deste gate, nunca substitutos de uma primária.
create function nano_lifecycle_interno.meta_pre_gate_duas_fontes(
 p_loja uuid,p_item uuid,p_execucao uuid,p_geracao bigint,p_versao integer,p_evidencias jsonb)
returns boolean language plpgsql stable security invoker set search_path='' as $meta$
declare e jsonb; c jsonb; f jsonb; d jsonb; v_leitura uuid;
 v_escopo jsonb; v_fato jsonb; v_hash text; v_emissor text;
 v_fontes text[]:='{}'; v_docs text[]:='{}'; v_hashes text[]:='{}';
 v_emissores text[]:='{}'; v_tipos text[]:='{}'; v_leituras uuid[]:='{}';
begin
 if current_user<>'nano_lifecycle_auditoria' or p_loja is null or p_item is null or p_execucao is null
 or p_geracao is null or p_versao is null or jsonb_typeof(p_evidencias) is distinct from 'array' then return false;end if;
 if jsonb_array_length(p_evidencias)<>2 then return false;end if;
 for e in select value from jsonb_array_elements(p_evidencias) loop
  if jsonb_typeof(e) is distinct from 'object' or not (e ?& array['candidato','leitura_id','sha256'])
   or e-array['candidato','leitura_id','sha256']<>'{}'::jsonb
   or jsonb_typeof(e->'candidato') is distinct from 'object'
   or coalesce(e->>'leitura_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
   or coalesce(e->>'sha256','') !~ '^[0-9a-f]{64}$' then return false;end if;
  c:=e->'candidato'; v_hash:=e->>'sha256'; v_leitura:=(e->>'leitura_id')::uuid;
  if jsonb_typeof(c->'escopo') is distinct from 'object' or jsonb_typeof(c->'fato') is distinct from 'object' then return false;end if;
  if v_escopo is null then v_escopo:=c->'escopo';v_fato:=c->'fato';
  elsif v_escopo is distinct from c->'escopo' or v_fato is distinct from c->'fato' then return false;end if;
  -- A autoridade, autoria, cronologia, revogação e unicidade do parecer
  -- são conferidas pelo pré-gate existente; não duplicar seus predicados.
  if nano_lifecycle_interno.nano_lifecycle_pre_gate(p_loja,p_item,p_execucao,p_geracao,p_versao,c,v_leitura,v_hash) is distinct from true then return false;end if;
  f:=nano_lifecycle_interno.nano_lifecycle_ler_fonte(p_loja,c->>'fonteId');
  d:=nano_lifecycle_interno.nano_lifecycle_ler_documento(p_loja,c->>'documentoId');
  v_emissor:=lower(regexp_replace(btrim(coalesce(f->>'emissor','')),'[[:space:]]+',' ','g'));
  if f is null or d is null or f->>'tipo' not in ('manual_montadora','catalogo_fabricante')
   or f->>'id' is null or d->>'id' is null or d->>'sha256' is distinct from v_hash
   or v_emissor='' or f->>'id'=any(v_fontes) or d->>'id'=any(v_docs)
   or v_hash=any(v_hashes) or v_emissor=any(v_emissores) or v_leitura=any(v_leituras) then return false;end if;
  v_fontes:=array_append(v_fontes,f->>'id'); v_docs:=array_append(v_docs,d->>'id');
  v_hashes:=array_append(v_hashes,v_hash);v_emissores:=array_append(v_emissores,v_emissor);
  v_tipos:=array_append(v_tipos,f->>'tipo');v_leituras:=array_append(v_leituras,v_leitura);
 end loop;
 -- Distinção cadastral não prova independência real/autenticidade externa.
 return coalesce(v_tipos @> array['manual_montadora','catalogo_fabricante'],false);
end $meta$;
revoke all on function nano_lifecycle_interno.meta_pre_gate_duas_fontes(uuid,uuid,uuid,bigint,integer,jsonb) from public,anon,authenticated,service_role,nano_lifecycle_produtor,nano_lifecycle_auditoria;
grant execute on function nano_lifecycle_interno.meta_pre_gate_duas_fontes(uuid,uuid,uuid,bigint,integer,jsonb) to nano_lifecycle_auditoria;
