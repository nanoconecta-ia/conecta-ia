-- [PROMOVIDA EM 2026-12-06 — META P1] Este arquivo deixou de ser minuta aplicável.
-- A fonte viva passou a ser supabase/migrations/20261206100000_meta_p1_inteligencia_automotiva_efetiva.sql,
-- que contem esta copia verbatim. NAO aplicar este arquivo diretamente: colide com a funcao ja efetiva.
-- Mantido como registro historico e rastreabilidade da decisao.

-- Nano EPC Multimarcas — contrato candidato de dossiê de triangulação.
-- CI descartável exclusivamente; não é migration nem autorização para propor.
-- Reusa public.fontes e public.pecas_ref; não grava grafo, não aprova.
-- A origem documental é declarada no dossiê e precisa ser conferida por humano.
-- O resultado mede completude estrutural, NÃO prova independência ou verdade.
create function private.meta_dossie_triangular_oem(p_origem uuid,p_destino uuid,p_evidencias jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 e jsonb; f public.fontes%rowtype; raiz text; canal text; mercado text; sentido text;
 validas jsonb:='[]'; recusadas int:=0; complementares int:=0; conflito boolean:=false;
 tecnica boolean:=false; triangulo boolean:=false;
begin
 if p_origem is null or p_destino is null or p_origem=p_destino
 or not exists(select 1 from public.pecas_ref where id=p_origem)
 or not exists(select 1 from public.pecas_ref where id=p_destino)
 or jsonb_typeof(p_evidencias) is distinct from 'array' then
  return jsonb_build_object('estado','entrada_invalida','aprovacao_automatica',false);
 end if;
 if jsonb_array_length(p_evidencias)>100 then
  return jsonb_build_object('estado','entrada_invalida','aprovacao_automatica',false);
 end if;
 for e in select value from jsonb_array_elements(p_evidencias) loop
  if jsonb_typeof(e) is distinct from 'object' then recusadas:=recusadas+1;continue;end if;
  if e->>'origem_peca_id' is distinct from p_origem::text or e->>'destino_peca_id' is distinct from p_destino::text
   or coalesce(e->>'fonte_id','') !~ '^[0-9a-fA-F-]{36}$' then recusadas:=recusadas+1;continue;end if;
  select * into f from public.fontes where id::text=lower(e->>'fonte_id');
  if not found then recusadas:=recusadas+1;continue;end if;
  raiz:=lower(btrim(coalesce(e->>'origem_documental','')));
  canal:=e->>'canal'; mercado:=upper(btrim(coalesce(f.mercado,''))); sentido:=e->>'sentido';
  if length(raiz) not between 3 and 200
   or nullif(btrim(e->>'observacao'),'') is null
   or nullif(btrim(e->>'localizador'),'') is null
   or (e->>'localizador' is distinct from f.url and e->>'localizador' is distinct from f.documento)
   or sentido is null or sentido not in ('corrobora','contradiz') then recusadas:=recusadas+1;continue;end if;
  -- O canal nunca eleva por si a autoridade da fonte registrada.
  if (case canal
   when 'epc_oem' then f.tipo in ('catalogo_montadora','epc','boletim_servico','homologacao')
   when 'fabricante' then f.tipo='doc_fabricante_componente'
   when 'b2b' then f.tipo in ('catalogo_comercial','doc_importador')
   when 'b2c' then f.tipo='catalogo_comercial'
   when 'base_licenciada' then f.tipo='base_licenciada' and f.licenciada
   else false end) is distinct from true then recusadas:=recusadas+1;continue;end if;
  -- Mercado não declarado e estrangeiro nunca sustentam automaticamente BR.
  if mercado<>'BR' then complementares:=complementares+1;continue;end if;
  if sentido='contradiz' then conflito:=true;continue;end if;
  validas:=validas||jsonb_build_array(jsonb_build_object('fonte_id',f.id,'canal',canal,'raiz',raiz));
 end loop;
 -- Dois documentos técnicos de raízes declaradas distintas; B2B/B2C
 -- são corroboradores. Mesmo fabricante republicado em vários sites não soma.
 select exists(select 1 from jsonb_array_elements(validas) a cross join jsonb_array_elements(validas) b
  where a->>'canal'='epc_oem' and b->>'canal'='fabricante'
   and a->>'fonte_id'<>b->>'fonte_id' and a->>'raiz'<>b->>'raiz') into tecnica;
 select exists(select 1 from jsonb_array_elements(validas) a cross join jsonb_array_elements(validas) b
  cross join jsonb_array_elements(validas) c cross join jsonb_array_elements(validas) d
  where a->>'canal'='epc_oem' and b->>'canal'='fabricante' and c->>'canal'='b2b' and d->>'canal'='b2c'
   and (select count(distinct x) from unnest(array[a->>'fonte_id',b->>'fonte_id',c->>'fonte_id',d->>'fonte_id']) x)=4
   and (select count(distinct x) from unnest(array[a->>'raiz',b->>'raiz',c->>'raiz',d->>'raiz']) x)=4) into triangulo;
 return jsonb_build_object('estado',case when conflito then 'conflito_revisao'
  when recusadas>0 then 'dossie_incompleto'
  when triangulo then 'triangulo_estruturado_a_confirmar'
  when tecnica then 'base_tecnica_a_confirmar' else 'indicio_a_confirmar' end,
  'base_tecnica',tecnica,'triangulo_estruturado',triangulo,'conflito_br',conflito,
  'evidencias_br',jsonb_array_length(validas),'complementares',complementares,'recusadas',recusadas,
  'independencia_verificada',false,'aprovacao_automatica',false);
end $$;
revoke all on function private.meta_dossie_triangular_oem(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.meta_dossie_triangular_oem(uuid,uuid,jsonb) to service_role;

-- META: correlacionar dossiê estrutural com uma aresta DIRETA já existente,
-- OEM e fabricante qualificados por IDs. Não prova intercambialidade física,
-- nem substitui a atestação CAT (que ainda não atesta fatos de cross-reference).
create function private.meta_referencia_direta_dossie(
 p_aresta uuid,p_origem uuid,p_destino uuid,p_fabricante uuid,p_evidencias jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $meta$
declare d jsonb; a public.ref_cruzada%rowtype; o public.pecas_ref%rowtype; t public.pecas_ref%rowtype;
begin
 select * into a from public.ref_cruzada r where r.id=p_aresta and r.origem_peca_id=p_origem and r.destino_peca_id=p_destino
  and r.mercado='BR' and r.tipo='referencia_cruzada' and r.restricoes is null and r.fonte_id is not null
  and r.status in ('a_confirmar','aprovado');
 if not found then return jsonb_build_object('estado','aresta_direta_nao_conferida','aprovacao_automatica',false);end if;
 select * into o from public.pecas_ref r where r.id=p_origem and r.classe='genuina' and r.montadora_id is not null and r.fonte_id is not null and r.status in ('a_confirmar','aprovado');
 if not found then return jsonb_build_object('estado','origem_oem_nao_conferida','aprovacao_automatica',false);end if;
 select * into t from public.pecas_ref r where r.id=p_destino and r.fabricante_id=p_fabricante and r.classe='aftermarket_equivalente'
  and r.fonte_id is not null and r.status in ('a_confirmar','aprovado')
  and exists(select 1 from public.fabricantes_peca f where f.id=p_fabricante);
 if not found then return jsonb_build_object('estado','fabricante_ou_peca_nao_conferido','aprovacao_automatica',false);end if;
 d:=private.meta_dossie_triangular_oem(p_origem,p_destino,p_evidencias);
 if d->>'estado' not in ('base_tecnica_a_confirmar','triangulo_estruturado_a_confirmar')
 or not exists(select 1 from jsonb_array_elements(p_evidencias) e where e->>'fonte_id'=o.fonte_id::text and e->>'canal'='epc_oem' and e->>'sentido'='corrobora')
 or not exists(select 1 from jsonb_array_elements(p_evidencias) e where e->>'fonte_id'=t.fonte_id::text and e->>'canal'='fabricante' and e->>'sentido'='corrobora')
 or not exists(select 1 from jsonb_array_elements(p_evidencias) e join public.fontes f on f.id::text=e->>'fonte_id'
  where f.id=a.fonte_id and f.mercado='BR' and e->>'canal' in ('epc_oem','fabricante') and e->>'sentido'='corrobora') then
  return jsonb_build_object('estado','evidencia_da_aresta_incompleta','aprovacao_automatica',false);
 end if;
 return jsonb_build_object('estado','referencia_direta_a_confirmar','aresta_id',a.id,'origem_peca_id',o.id,
 'destino_peca_id',t.id,'fabricante_id',t.fabricante_id,'oem',o.codigo,'codigo_fabricante',t.codigo,
 'fonte_oem_id',o.fonte_id,'fonte_fabricante_id',t.fonte_id,'fonte_aresta_id',a.fonte_id,
 'periodo_inicio',a.periodo_inicio,'periodo_fim',a.periodo_fim,'mercado','BR',
 'dossie',d,'equivalencia_comprovada',false,'aplicacao_transferida',false,'aprovacao_automatica',false);
end $meta$;
revoke all on function private.meta_referencia_direta_dossie(uuid,uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.meta_referencia_direta_dossie(uuid,uuid,uuid,uuid,jsonb) to service_role;
