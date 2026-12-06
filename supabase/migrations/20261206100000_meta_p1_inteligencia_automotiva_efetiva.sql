-- META P1 — INTEGRACAO EFETIVA DAS ESTRUTURAS DE INTELIGENCIA AUTOMOTIVA
--
-- Promove para o schema real os classificadores read-only que ate aqui existiam
-- apenas como minutas em docs/conector-ia/porteiro-concessoes/ e eram validados
-- dentro da transacao de um teste candidato (portanto descartados ao fim dele).
-- Sem esta promocao nada no sistema podia chama-los: logica provada, nao efetiva.
--
-- ESCOPO (deliberadamente o subconjunto SEM conflito arquitetural):
--   private.meta_fonte_finalidade_br      -- 26 canais de conhecimento: GS1, FENABRAVE,
--                                            FIPE, TecDoc, ACES/PIES, EPC, fonte x finalidade
--   private.meta_contexto_veicular_br     -- genealogia BR/internacional: modelo, geracao,
--                                            versao, motor, janela de fabricacao
--   private.meta_dossie_triangular_oem    -- evidencia individual -> grafo OEM (triangulacao)
--   private.meta_referencia_direta_dossie -- referencia direta por evidencia documental
--
-- NAO ENTRA NESTA MIGRATION (conflito real, exige reconciliacao antes):
--   INFRA/ESCOPO/RESERVA/APLICACAO_EVIDENCIA e GRAFO/PRE_GATE/FONTES_VINCULADAS,
--   porque usam `create or replace` sobre public.mcp_propor_reserva e
--   public.mcp_reservar_tarefa_individual, que JA EXISTEM canonicamente em
--   20261202014500, 20261205100011 e 20261205113513 -- sobrescreve-las criaria
--   autoridade concorrente, o oposto da arquitetura unica. E dependem do schema
--   nano_lifecycle_interno, que nenhuma migration cria.
--
-- PROPRIEDADES: nao destrutiva (nenhum DROP, nenhum DML, nenhuma tabela, nenhuma
-- alteracao de ACL de objeto existente). Todas as funcoes sao `stable`,
-- `security invoker`, `search_path=''`, sem EXECUTE para anon/authenticated.
-- Reversao manual: drop das 4 funcoes abaixo (ver rodape).
--
-- FONTE: copia verbatim das minutas citadas, que passam a ser historicas.

-- ===== docs/conector-ia/porteiro-concessoes/FONTE_FINALIDADE_BR_META.sql =====
-- META: finalidade da evidência brasileira, não autorização de aplicação.
-- Candidato de leitura exclusivamente CI descartável. Reusa public.fontes.
-- A classe é declaração a conferir: URL, tipo e escopo não autenticam documento.
create function private.meta_fonte_finalidade_br(
 p_fonte uuid,p_canal text,p_fato text,p_localizador text)
returns jsonb language plpgsql stable security invoker set search_path='' as $meta$
declare f public.fontes%rowtype; v_categoria text; v_host text;
begin
 select * into f from public.fontes x where x.id=p_fonte;
 if not found or f.mercado is distinct from 'BR' or nullif(btrim(p_localizador),'') is null
 or (p_localizador is distinct from f.url and p_localizador is distinct from f.documento)
 then return jsonb_build_object('estado','fonte_nao_conferida','homologada',false,'prova_aplicacao',false);end if;
 -- URL oficial é condição de classificação regulatória, não prova autenticidade.
 v_host:=lower(substring(f.url from '^https://([A-Za-z0-9.-]+)(?:/|$)'));
 v_categoria:=case
 when p_canal='inmetro' and f.tipo='homologacao' and v_host in ('www.gov.br','registro.inmetro.gov.br','prodcert.inmetro.gov.br')
  and (v_host<>'www.gov.br' or f.url like 'https://www.gov.br/inmetro/%')
  and p_fato='conformidade_produto' then 'regulatoria_especifica'
 when p_canal='senatran' and f.tipo='homologacao' and v_host in ('www.gov.br','dados.transportes.gov.br')
  and (v_host<>'www.gov.br' or f.url like 'https://www.gov.br/transportes/%')
  and p_fato='homologacao_versao' then 'regulatoria_especifica'
 when p_canal='ibama' and f.tipo='homologacao' and v_host='www.gov.br' and f.url like 'https://www.gov.br/ibama/%'
  and p_fato='configuracao_emissoes' then 'regulatoria_especifica'
 when p_canal='abnt' and f.tipo='associacao_padrao' and v_host in ('www.abntcatalogo.com.br','abntcatalogo.com.br','www.abnt.org.br','abnt.org.br')
  and p_fato='requisito_normativo' then 'normativa'
 when p_canal='rble' and f.tipo in ('homologacao','outra') and v_host='www.gov.br' and f.url like 'https://www.gov.br/inmetro/%'
  and p_fato='escopo_acreditacao' then 'acreditacao'
 when p_canal='laboratorio' and f.tipo='outra' and p_fato='resultado_ensaio' then 'ensaio_a_verificar'
 when p_canal='latinncap' and f.tipo='outra' and v_host in ('www.latinncap.com','latinncap.com')
  and p_fato='seguranca_veiculo_testado' then 'ensaio_a_verificar'
 -- GS1 identifica o item comercial e o titular; não prova fabricante físico,
 -- origem de fabricação, fornecimento OE ou aplicação. CCG não altera fiscal.
 when p_canal='gs1' and f.tipo in ('associacao_padrao','base_licenciada','outra')
  and (f.tipo<>'base_licenciada' or f.licenciada)
  and v_host in ('www.gs1br.org','gs1br.org','verifiedbygs1.gs1br.org','portalapi.gs1br.org','www.gs1.org','gs1.org')
  and p_fato in ('identidade_gtin','titular_gtin','embalagem_comercial','classificacao_gpc') then 'identidade_comercial_a_conferir'
 when p_canal='ccg' and f.tipo='outra' and v_host in ('moc.sped.fazenda.pr.gov.br','www.nfe.fazenda.gov.br','dfe-portal.svrs.rs.gov.br')
  and p_fato='situacao_cadastral_gtin' then 'cadastro_fiscal_consultivo'
 when p_canal='inpi' and f.tipo='outra' and v_host in ('www.gov.br','dadosabertos.inpi.gov.br')
  and (v_host<>'www.gov.br' or f.url like 'https://www.gov.br/inpi/%')
  and p_fato='titularidade_marca' then 'propriedade_industrial_a_conferir'
 when p_canal='anp' and f.tipo='homologacao' and v_host='www.gov.br' and f.url like 'https://www.gov.br/anp/%'
  and p_fato='registro_lubrificante' then 'regulatoria_especifica'
 when p_canal='frota_senatran' and f.tipo='outra' and v_host in ('www.gov.br','dados.transportes.gov.br')
  and (v_host<>'www.gov.br' or f.url like 'https://www.gov.br/transportes/%')
  and p_fato='estatistica_frota' then 'estatistica_agregada'
 when p_canal='recall' and f.tipo in ('outra','boletim_servico') and v_host in ('www.gov.br','dados.transportes.gov.br','portaliq.mdic.gov.br')
  and (v_host<>'www.gov.br' or f.url like 'https://www.gov.br/pt-br/servicos/realizar-consulta-sobre-recall-de-veiculos%' or f.url like 'https://www.gov.br/transportes/%')
  and p_fato='campanha_seguranca' then 'alerta_seguranca_a_conferir'
 -- Demanda, identificadores externos e dados licenciados não provam BOM.
 when p_canal='fenabrave' and f.tipo='outra' and v_host in ('www.fenabrave.org.br','fenabrave.org.br')
  and p_fato='estatistica_emplacamentos' then 'estatistica_agregada'
 when p_canal='fipe' and f.tipo='outra' and v_host in ('fipe.org.br','www.fipe.org.br','veiculos.fipe.org.br')
  and p_fato in ('identificador_comercial_veiculo','ano_modelo') then 'identidade_veicular_a_conferir'
 when p_canal='tecdoc' and f.tipo='base_licenciada' and f.licenciada
  and p_fato in ('identificador_veicular_externo','aplicacao_peca','referencia_cruzada') then 'base_tecnica_licenciada_a_atestar'
 when p_canal='aces' and f.tipo='base_licenciada' and f.licenciada
  and p_fato in ('identificador_veicular_externo','aplicacao_peca') then 'base_tecnica_licenciada_a_atestar'
 when p_canal='pies' and f.tipo='base_licenciada' and f.licenciada
  and p_fato in ('identidade_gtin','codigo_fabricante','especificacao_peca','classificacao_produto') then 'dados_produto_licenciados_a_conferir'
 when p_canal in ('jato','molicar','kbb') and f.tipo='base_licenciada' and f.licenciada
  and p_fato in ('identificador_comercial_veiculo','ficha_tecnica','ano_modelo') then 'identidade_veicular_licenciada_a_conferir'
 when p_canal='imprensa' and f.tipo='outra' and p_fato in ('cronologia_comercial','ficha_tecnica','configuracao_testada') then 'corroboracao_editorial'
 when p_canal='epc_oem' and f.tipo in ('epc','catalogo_montadora','boletim_servico') and p_fato in ('referencia_oem','aplicacao_peca') then 'tecnica_a_atestar'
 when p_canal='fabricante' and f.tipo='doc_fabricante_componente' and p_fato in ('codigo_fabricante','aplicacao_peca','especificacao_peca') then 'tecnica_a_atestar'
 when p_canal='importador' and f.tipo='doc_importador' and p_fato='referencia_comercial' then 'comercial_a_conferir'
 when p_canal in ('b2b','b2c') and f.tipo='catalogo_comercial' and p_fato='referencia_comercial' then 'comercial_a_conferir'
 end;
 if v_categoria is null then return jsonb_build_object('estado','finalidade_nao_sustentada','homologada',false,'prova_aplicacao',false);end if;
 return jsonb_build_object('estado','classificacao_a_confirmar','categoria',v_categoria,'fonte_id',f.id,
 'canal',p_canal,'fato',p_fato,'mercado','BR','conteudo_verificado',false,'vigencia_verificada',false,
 'emissor_verificado',false,'prova_aplicacao',false,'homologada',false,'aprovacao_automatica',false);
end $meta$;
revoke all on function private.meta_fonte_finalidade_br(uuid,text,text,text) from public,anon,authenticated;
grant execute on function private.meta_fonte_finalidade_br(uuid,text,text,text) to service_role;

-- ===== docs/conector-ia/porteiro-concessoes/CONTEXTO_VEICULAR_BR_META.sql =====
-- META Brasil: identidade de versão/motor e cronologia explicitamente tipada.
-- Candidato consultivo, somente CI descartável. Não é autorização nem aplicação.
-- Reusa versões, família, motor, vínculo, eventos e fontes existentes.
create function private.meta_contexto_veicular_br(
 p_versao uuid,p_motor uuid,p_inicio_evento uuid,p_fim_evento uuid,p_fato jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $meta$
declare v public.versoes%rowtype; m public.motores%rowtype; fam public.familias_motor%rowtype;
 ini public.eventos_veiculo%rowtype; fim public.eventos_veiculo%rowtype;
 tipo_ini text; tipo_fim text; ano_ini int; ano_fim int; regime text;
begin
 if p_versao is null or p_motor is null or p_inicio_evento is null or p_fim_evento is null
 or p_inicio_evento=p_fim_evento or jsonb_typeof(p_fato) is distinct from 'object'
 or not(p_fato ?& array['montadora_id','modelo_id','geracao_id','versao','motor_codigo','motor_variante','cilindrada_cc','combustivel','regime','tipo_ano','ano_inicio','ano_fim'])
 or p_fato-array['montadora_id','modelo_id','geracao_id','versao','motor_codigo','motor_variante','cilindrada_cc','combustivel','regime','tipo_ano','ano_inicio','ano_fim']<>'{}'::jsonb
 or coalesce(p_fato->>'ano_inicio','') !~ '^[0-9]{4}$' or coalesce(p_fato->>'ano_fim','') !~ '^[0-9]{4}$'
 or coalesce(p_fato->>'cilindrada_cc','') !~ '^[0-9]{1,6}$'
 or jsonb_typeof(p_fato->'ano_inicio') is distinct from 'number' or jsonb_typeof(p_fato->'ano_fim') is distinct from 'number'
 or jsonb_typeof(p_fato->'cilindrada_cc') is distinct from 'number'
 then return jsonb_build_object('estado','fato_invalido','homologada',false);end if;
 ano_ini:=(p_fato->>'ano_inicio')::int;ano_fim:=(p_fato->>'ano_fim')::int;
 if ano_ini<1900 or ano_fim<ano_ini or ano_fim>extract(year from current_date)+1 then
 return jsonb_build_object('estado','periodo_invalido','homologada',false);end if;
 regime:=case p_fato->>'regime' when 'importado' then 'importado_pronto' when 'ckd' then 'ckd' when 'skd' then 'skd' when 'nacional' then 'nacional' end;
 -- Ano-modelo CRLV não é inferido de fabricação/importação/venda.
 -- Intervalo aberto ou mudança de regime requerem prova própria posterior.
 case p_fato->>'tipo_ano'
 when 'comercializacao_brasil' then tipo_ini:='inicio_comercializacao_br';tipo_fim:='fim_comercializacao_br';
 when 'importacao_brasil' then tipo_ini:='inicio_importacao';tipo_fim:='fim_importacao';
 when 'fabricacao' then tipo_ini:='inicio_fabricacao';tipo_fim:='fim_fabricacao';
 else return jsonb_build_object('estado','tipo_ano_sem_prova_especifica','homologada',false);
 end case;
 select x.* into v from public.versoes x join public.geracoes g on g.id=x.geracao_id join public.modelos mo on mo.id=g.modelo_id
 join public.fontes f on f.id=x.regime_fonte_id
 where x.id=p_versao and x.mercado='BR' and x.nome_comercial=p_fato->>'versao'
 and g.id::text=p_fato->>'geracao_id' and mo.id::text=p_fato->>'modelo_id' and mo.montadora_id::text=p_fato->>'montadora_id'
 and x.regime_montagem=regime and x.propulsao in ('combustao','hibrido')
 and f.mercado='BR' and f.tipo in ('catalogo_montadora','epc','homologacao','doc_importador','boletim_servico');
 if not found then return jsonb_build_object('estado','versao_ou_regime_nao_conferido','homologada',false);end if;
 select x.* into m from public.motores x join public.fontes f on f.id=x.fonte_id
 where x.id=p_motor and x.codigo=p_fato->>'motor_codigo' and x.variante=p_fato->>'motor_variante'
 and x.cilindrada_cc=(p_fato->>'cilindrada_cc')::int and x.combustivel=p_fato->>'combustivel'
 and x.status='aprovado' and f.mercado='BR' and f.tipo in ('catalogo_montadora','epc','doc_fabricante_componente','homologacao','boletim_servico');
 if not found then return jsonb_build_object('estado','motor_nao_conferido','homologada',false);end if;
 select * into fam from public.familias_motor where id=m.familia_id;
 if not exists(select 1 from public.versao_motor x join public.fontes f on f.id=x.fonte_id
 where x.versao_id=p_versao and x.motor_id=p_motor and x.status='aprovado'
 and x.periodo_inicio<=ano_ini and x.periodo_fim>=ano_fim and f.mercado='BR'
 and f.tipo in ('catalogo_montadora','epc','doc_fabricante_componente','homologacao','boletim_servico')) then
 return jsonb_build_object('estado','vinculo_motor_nao_conferido','homologada',false);end if;
 select x.* into ini from public.eventos_veiculo x join public.fontes f on f.id=x.fonte_id
 where x.id=p_inicio_evento and x.versao_id=p_versao and (x.geracao_id is null or x.geracao_id=v.geracao_id)
 and x.mercado='BR' and x.tipo=tipo_ini and x.status='aprovado' and x.precisao in ('dia','mes','ano')
 and extract(year from x.data_evento)=ano_ini and f.mercado='BR' and f.tipo in ('catalogo_montadora','epc','homologacao','doc_importador','boletim_servico');
 if not found then return jsonb_build_object('estado','inicio_nao_conferido','homologada',false);end if;
 select x.* into fim from public.eventos_veiculo x join public.fontes f on f.id=x.fonte_id
 where x.id=p_fim_evento and x.versao_id=p_versao and (x.geracao_id is null or x.geracao_id=v.geracao_id)
 and x.mercado='BR' and x.tipo=tipo_fim and x.status='aprovado' and x.precisao in ('dia','mes','ano')
 and extract(year from x.data_evento)=ano_fim and x.data_evento>=ini.data_evento
 and f.mercado='BR' and f.tipo in ('catalogo_montadora','epc','homologacao','doc_importador','boletim_servico');
 if not found then return jsonb_build_object('estado','fim_nao_conferido','homologada',false);end if;
 return jsonb_build_object('estado','contexto_estrutural_a_confirmar','versao_id',v.id,'motor_id',m.id,
 'familia_motor_id',fam.id,'fabricante_motor_declarado',fam.fabricante,'desenvolvedor_declarado',fam.desenvolvedor,
 'regime',v.regime_montagem,'regime_fonte_id',v.regime_fonte_id,'tipo_ano',p_fato->>'tipo_ano',
 'inicio_fonte_id',ini.fonte_id,'fim_fonte_id',fim.fonte_id,'ano_inicio',ano_ini,'ano_fim',ano_fim,
 'identidade_fisica_comprovada',false,'vigencia_regime_comprovada',false,'periodo_motor_tipo_ano_comprovado',false,
 'conteudo_documental_verificado',false,'homologada',false);
end $meta$;
revoke all on function private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb) to service_role;

-- ===== docs/conector-ia/porteiro-concessoes/TRIANGULACAO_OEM_META.sql =====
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

-- DOWN (reversao manual, nao automatica):
--   drop function if exists private.meta_fonte_finalidade_br(uuid,text,text,text);
--   drop function if exists private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb);
--   drop function if exists private.meta_dossie_triangular_oem(uuid,uuid,jsonb);
--   drop function if exists private.meta_referencia_direta_dossie(uuid,uuid,uuid,uuid,jsonb);
-- Nao apagar tabelas da genealogia nem evidencias para forcar rollback.
