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
