-- META: cobertura de fonte individual nas cinco relações do CAT-131.
-- Apenas PostgreSQL descartável. Nenhuma homologação, registro ou alteração do gate legado.
-- Snapshot derivado do SQL CAT-133 do HEAD 3f3f78ae11493b82db5b49584b841445cd58b74c; predicados legados preservados.
begin;
create function nano_lifecycle_interno.meta_snapshot_arestas(p_loja uuid,p_aplicacao uuid,p_candidato jsonb,p_fontes jsonb)
returns jsonb language sql stable security invoker set search_path='' as $snapshot$
 select to_jsonb(a.*)||jsonb_build_object('marca_conferida',to_jsonb(m.*),'grafo_conferido',jsonb_build_object('montadora',to_jsonb(ma.*),'modelo',to_jsonb(mo.*),'geracao',to_jsonb(g.*),'versao',to_jsonb(ve.*),'motor',to_jsonb(mt.*),'vinculo_motor',to_jsonb(vm.*),'fonte_motor',to_jsonb(fm.*),'fonte_vinculo',to_jsonb(fv.*),'produto_peca',to_jsonb(pp.*),'peca',to_jsonb(pr.*),'aplicacao_peca',to_jsonb(pa.*),'fonte_produto_peca',to_jsonb(fp.*),'fonte_peca',to_jsonb(fr.*),'fonte_aplicacao_peca',to_jsonb(fa.*)))
 from public.produto_aplicacoes a join public.marcas m on m.id=a.marca_veiculo_id and m.id=a.montadora_origem_id and m.loja_id=a.loja_id
 join public.versao_motor vm on vm.versao_id=a.nano_versao_id and vm.motor_id=a.nano_motor_id
 join public.versoes ve on ve.id=vm.versao_id
 join public.geracoes g on g.id=ve.geracao_id
 join public.modelos mo on mo.id=g.modelo_id
 join public.montadoras ma on ma.id=mo.montadora_id
 join public.motores mt on mt.id=vm.motor_id
 join public.fontes fm on fm.id=mt.fonte_id
 join public.fontes fv on fv.id=vm.fonte_id
 join public.produto_pecas_ref pp on pp.id=a.nano_produto_peca_ref_id and pp.loja_id=a.loja_id and pp.produto_id=a.produto_id
 join public.pecas_ref pr on pr.id=pp.peca_id
 join public.pecas_aplicacoes_tecnicas pa on pa.id=a.nano_peca_aplicacao_id and pa.peca_id=pr.id and pa.versao_id=ve.id and pa.motor_id=mt.id
 join public.fontes fp on fp.id=pp.fonte_id
 join public.fontes fr on fr.id=pr.fonte_id
 join public.fontes fa on fa.id=pa.fonte_id
 where a.loja_id=p_loja and a.id=p_aplicacao and a.produto_id::text=p_candidato->'escopo'->>'produto'
  and a.codigo_oem=p_candidato->'fato'->>'oem' and a.modelo=p_candidato->'fato'->>'modelo'
  and a.motorizacao=p_candidato->'fato'->>'motor'
  and a.ano_inicial::text=p_candidato->'fato'->>'ano_inicio' and a.ano_final::text=p_candidato->'fato'->>'ano_fim'
  and a.nano_geracao_veicular=p_candidato->'fato'->>'geracao'
  and a.nano_emissao=p_candidato->'fato'->>'emissao'
  and a.nano_mercado=p_candidato->'fato'->>'mercado'
  and a.nano_tipo_ano=p_candidato->'fato'->>'tipo_ano'
  and ma.nome=m.nome and mo.nome=a.modelo and g.codigo_interno=a.nano_geracao_veicular
  and ve.mercado=a.nano_mercado and mt.codigo=a.motorizacao and mt.sistema_emissoes=a.nano_emissao
  and mt.status='aprovado' and vm.status='aprovado'
  and vm.periodo_inicio<=a.ano_inicial and vm.periodo_fim>=a.ano_final
  and fm.mercado=a.nano_mercado and fv.mercado=a.nano_mercado
  and pp.relacao='e_esta_peca' and pp.status='aprovado' and pp.verificado_em is not null
  and pr.classe='genuina' and pr.montadora_id=ma.id and pr.codigo=a.codigo_oem and pr.status='aprovado' and pr.verificado_em is not null
  and pa.status='aprovado' and pa.verificado_em is not null and pa.mercado=a.nano_mercado
  and pa.periodo_inicio<=a.ano_inicial and pa.periodo_fim>=a.ano_final
  and pa.faixa_serie is null and pa.restricoes is null
  and fp.mercado=a.nano_mercado and fr.mercado=a.nano_mercado and fa.mercado=a.nano_mercado
  -- Escopo conservador: todas as fontes devem apontar ao mesmo conteúdo
  -- efetivamente atestado; hash de metadados, URL ou rótulo não é suficiente.
  and fm.nano_documento_sha256=p_fontes->>fm.id::text
  and fv.nano_documento_sha256=p_fontes->>fv.id::text
  and fp.nano_documento_sha256=p_fontes->>fp.id::text
  and fr.nano_documento_sha256=p_fontes->>fr.id::text
  and fa.nano_documento_sha256=p_fontes->>fa.id::text
  -- Exigir as duas fontes atestadas efetivamente utilizadas em pelo menos uma aresta.
  and (select count(distinct x) from unnest(array[fm.id,fv.id,fp.id,fr.id,fa.id]) x)=2
  and a.status='a_confirmar' and not a.pagina_indexavel
  and fm.tipo in ('catalogo_montadora','epc','doc_fabricante_componente')
  and fv.tipo in ('catalogo_montadora','epc','doc_fabricante_componente')
  and fp.tipo in ('catalogo_montadora','epc','doc_fabricante_componente')
  and fr.tipo in ('catalogo_montadora','epc','doc_fabricante_componente')
  and fa.tipo in ('catalogo_montadora','epc','doc_fabricante_componente')
  and m.nome=p_candidato->'fato'->>'montadora' and m.tipo='veiculo' and m.status='aprovado';
$snapshot$;
alter function nano_lifecycle_interno.meta_snapshot_arestas(uuid,uuid,jsonb,jsonb) owner to nano_lifecycle_gate_registrador;
revoke all on function nano_lifecycle_interno.meta_snapshot_arestas(uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role,nano_lifecycle_produtor,nano_lifecycle_auditoria;
-- O helper é uma consulta de cobertura, não um pré-gate autorizador. A fronteira
-- pública para o auditor é a composição INVOKER abaixo. A consulta interna
-- revalida por si mesma os dois pareceres e retorna apenas booleano.
create function nano_lifecycle_interno.meta_cobertura_arestas(
 p_loja uuid,p_item uuid,p_execucao uuid,p_geracao bigint,p_versao integer,
 p_aplicacao uuid,p_evidencias jsonb)
returns boolean language plpgsql volatile security definer set search_path='' set nano.gate_loja='' as $meta$
declare e jsonb; c jsonb; base jsonb; fontes jsonb:='{}'; v_id text; v_hash text; v_tipo text; tipos text[]:='{}';
begin
 if p_loja is null or p_item is null or p_execucao is null or p_aplicacao is null
 or p_geracao is null or p_versao is null or current_setting('transaction_isolation')<>'read committed'
 or pg_has_role(session_user,'nano_lifecycle_gate_registrador','MEMBER')
 or nano_lifecycle_interno.nano_lifecycle_verificador_autorizado(p_loja,session_user::text) is distinct from true
 or jsonb_typeof(p_evidencias) is distinct from 'array' then return false;end if;
 if jsonb_array_length(p_evidencias)<>2 then return false;end if;
 -- Namespace e ordem de exclusão já usados pelo registrador CAT.
 if not pg_try_advisory_xact_lock(hashtextextended('nano.gate.documental:'||p_loja::text,0))
 or not pg_try_advisory_xact_lock_shared(hashtextextended('nano.gate.grafo.veicular',0)) then return false;end if;
 perform set_config('nano.gate_loja',p_loja::text,true);
 for e in select value from jsonb_array_elements(p_evidencias) loop
  if jsonb_typeof(e) is distinct from 'object' or not(e ?& array['candidato','leitura_id','sha256'])
  or e-array['candidato','leitura_id','sha256']<>'{}'::jsonb
  or coalesce(e->>'leitura_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  or coalesce(e->>'sha256','') !~ '^[0-9a-f]{64}$' then return false;end if;
  c:=e->'candidato';v_id:=c->>'fonteId';v_hash:=e->>'sha256';
  if coalesce(v_id,'') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  or fontes ? v_id or exists(select 1 from jsonb_each_text(fontes) j where j.value=v_hash) then return false;end if;
  if base is null then base:=c;elsif base->'escopo' is distinct from c->'escopo' or base->'fato' is distinct from c->'fato' then return false;end if;
  if nano_lifecycle_interno.nano_lifecycle_pre_gate(p_loja,p_item,p_execucao,p_geracao,p_versao,c,(e->>'leitura_id')::uuid,v_hash) is distinct from true then return false;end if;
  select f.tipo into v_tipo from public.fontes f where f.id=v_id::uuid and f.nano_documento_sha256=v_hash and f.mercado='BR'
   and f.tipo in ('epc','catalogo_montadora','doc_fabricante_componente');
  if not found then return false;end if;
  tipos:=array_append(tipos,case when v_tipo='doc_fabricante_componente' then 'fabricante' else 'montadora' end);
  fontes:=fontes||jsonb_build_object(v_id,v_hash);
 end loop;
 if not(tipos @> array['montadora','fabricante']) then return false;end if;
 return nano_lifecycle_interno.meta_snapshot_arestas(p_loja,p_aplicacao,base,fontes) is not null;
end $meta$;
alter function nano_lifecycle_interno.meta_cobertura_arestas(uuid,uuid,uuid,bigint,integer,uuid,jsonb) owner to nano_lifecycle_gate_registrador;
revoke all on function nano_lifecycle_interno.meta_cobertura_arestas(uuid,uuid,uuid,bigint,integer,uuid,jsonb) from public,anon,authenticated,service_role,nano_lifecycle_produtor,nano_lifecycle_auditoria;
grant execute on function nano_lifecycle_interno.meta_cobertura_arestas(uuid,uuid,uuid,bigint,integer,uuid,jsonb) to nano_lifecycle_auditoria;
create function nano_lifecycle_interno.meta_conferir_grafo_duas_fontes(
 p_loja uuid,p_item uuid,p_execucao uuid,p_geracao bigint,p_versao integer,p_aplicacao uuid,p_evidencias jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $meta$
begin
 if nano_lifecycle_interno.meta_pre_gate_fontes_vinculadas(p_loja,p_item,p_execucao,p_geracao,p_versao,p_evidencias) is distinct from true
 or nano_lifecycle_interno.meta_cobertura_arestas(p_loja,p_item,p_execucao,p_geracao,p_versao,p_aplicacao,p_evidencias) is distinct from true
 -- Revalidar a correspondência privada/global e emissores DEPOIS da aquisição das travas.
 or nano_lifecycle_interno.meta_pre_gate_fontes_vinculadas(p_loja,p_item,p_execucao,p_geracao,p_versao,p_evidencias) is distinct from true then
  return jsonb_build_object('estado','retida','homologada',false);
 end if;
 return jsonb_build_object('estado','cobertura_documental_conferida','arestas',5,'fontes',2,'homologada',false);
end $meta$;
revoke all on function nano_lifecycle_interno.meta_conferir_grafo_duas_fontes(uuid,uuid,uuid,bigint,integer,uuid,jsonb) from public,anon,authenticated,service_role,nano_lifecycle_produtor,nano_lifecycle_auditoria;
grant execute on function nano_lifecycle_interno.meta_conferir_grafo_duas_fontes(uuid,uuid,uuid,bigint,integer,uuid,jsonb) to nano_lifecycle_auditoria;
commit;
