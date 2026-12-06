-- T3: somente propostas. Fonte aceitável sintaticamente não equivale a fato comprovado.
create function private.mcp_fonte_valida(v text)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare s text:=btrim(coalesce(v,'')); h text; caminho text;
begin
 if length(s) not between 8 and 600 or s~'[[:cntrl:]]' then return false;end if;
 if s~'^//' or s~'(^|[^0-9])([0-9]{1,3}\.){3}[0-9]{1,3}([^0-9]|$)' then return false;end if;
 if s !~* '(https?:|://|www\.)' then
  return s !~* '(vertexaisearch|google\.com/url|bing\.com/ck|localhost|mercadolivre\.com\.br|bit\.ly|tinyurl\.com|(^|[^a-z])t\.co([^a-z]|$))';
 end if;
 if s !~* '^https://[a-z0-9.-]+(/[^[:space:]\\]*)?$' then return false;end if;
 h:=substring(lower(s) from '^https://([a-z0-9.-]+)');
 if h is null or h !~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$' or strpos(h,'..')>0 then return false;end if;
 if h~'(^|\.)(localhost|local|internal|lan|test|invalid|onion)$' or h~'(^|\.)(vertexaisearch\.cloud\.google\.com|bit\.ly|tinyurl\.com|t\.co|mercadolivre\.com\.br|mercadolibre\.com|googleadservices\.com|amzn\.to|shopee\.com\.br|amazon\.com\.br)$' then return false;end if;
 caminho:=substring(s from length('https://')+length(h)+1);
 if (h~'(^|\.)google\.[a-z.]+$' and caminho~*'^/(url|search)([/?#]|$)') or (h~'(^|\.)bing\.com$' and caminho~*'^/(ck|search)([/?#]|$)') then return false;end if;
 return s !~* '(%(2f|5c|3a|40|00)|[?&](token|access_token|signature|key|api_key|url|redirect|target)=)';
end $$;
revoke all on function private.mcp_fonte_valida(text) from public,anon,authenticated;
grant execute on function private.mcp_fonte_valida(text) to service_role;

-- Candidato de integração #555, #578 e #581, exclusivamente no teste transacional.
-- Requer INFRA_META_555_581.sql e ESCOPO_META_581.sql. NÃO instalar em runtime.
-- Preserva a RPC canônica e ACL; adiciona concessão obrigatória, cota e escopo.
-- C2/C4 persistência candidata, exige validadores APLICACAO_EVIDENCIA_META_581.sql.
create or replace function public.mcp_reservar_tarefa_individual(p_loja uuid,p_dono text,p_tarefa uuid,p_produto uuid,p_sku text,p_tentativa int default null,p_encerrar_bloqueado boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' set lock_timeout = '3s' as $$
declare
 t public.enriquecimento_tarefas%rowtype;
 p public.produtos%rowtype;
 instante timestamptz;
 concessao uuid;
 limite_concessao timestamptz;
 campos_concessao text[];
 limite_credencial timestamptz;
 prazo timestamptz;
 cred_id uuid;
 usuario uuid;
 dispositivo uuid;
begin
 if p_loja is null or p_tarefa is null or p_produto is null or p_sku is null or btrim(p_sku)='' or length(p_sku)>80 or p_dono is null or p_dono !~ '^(mcp|oauth):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
  return jsonb_build_object('erro','Identificadores inválidos.');
 end if;
 -- Serializa TODAS as reservas MCP da loja, inclusive credenciais distintas.
 -- Locks de leitura preservam as travas originais de produto, pausa e identidade.
 perform pg_advisory_xact_lock(hashtextextended('mcp_executor_loja:'||p_loja::text,0));
 lock table public.produtos, public.produto_automacao, public.produto_travas in share mode;
 select * into t from public.enriquecimento_tarefas
 where loja_id=p_loja and id=p_tarefa and produto_id=p_produto for update;
 if not found or not (t.tipo='mcp:cadastro' or t.tipo like 'mcp:cadastro:%') then
  return jsonb_build_object('erro','Tarefa específica não autorizada para MCP.');
 end if;
 if p_tentativa is not null and (t.status<>'reivindicada' or t.lease_por is distinct from p_dono or t.tentativas<>p_tentativa or t.lease_ate is null or t.lease_ate<=clock_timestamp()) then
  return jsonb_build_object('erro','Reserva inexistente, vencida ou de outra tentativa.');
 end if;
 if t.mcp_agente_autorizado is distinct from p_dono or t.mcp_autorizado_por is null or t.mcp_autorizado_em is null then
  return jsonb_build_object('erro','Tarefa não autorizada para esta credencial.');
 end if;
 select * into p from public.produtos where loja_id=p_loja and id=p_produto and sku=p_sku ;
 if not found or (not (p_tentativa is not null and p_encerrar_bloqueado) and (p.situacao is distinct from 'A' or p.bling_id is null or btrim(p.bling_id::text)='')) then
  return jsonb_build_object('erro','Identidade ou situação divergente.');
 end if;
 if not (p_tentativa is not null and p_encerrar_bloqueado) and t.mcp_sku_reservado is not null and (t.mcp_sku_reservado is distinct from p.sku or t.mcp_bling_id_reservado is distinct from p.bling_id::text) then
  return jsonb_build_object('erro','Identidade do produto mudou desde a reserva.');
 end if;
 if not (p_tentativa is not null and p_encerrar_bloqueado) and (exists(select 1 from public.produto_automacao where loja_id=p_loja and produto_id=p_produto and pausado=true)
 or exists(select 1 from public.produto_travas where loja_id=p_loja and produto_id=p_produto and estado is distinct from 'liberado_propostas')) then
  return jsonb_build_object('erro','Produto pausado ou travado pelo Porteiro.');
 end if;
 -- Revalidação no mesmo commit da reserva. FOR SHARE impede revogação/alteração
 -- concorrente das linhas existentes até finalizar; não recebe token nem hash.
 cred_id:=split_part(p_dono,':',2)::uuid;
 perform 1 from public.lojas where id=p_loja and ativa for share;
 if not found then return jsonb_build_object('erro','Loja indisponível.'); end if;
 if split_part(p_dono,':',1)='mcp' then
  select criada_por, expira_em into usuario, limite_credencial from public.loja_mcp_chaves
   where id=cred_id and loja_id=p_loja and revogada_em is null
     and expira_em>clock_timestamp() and 'propor'=any(escopos) for share;
  if not found then return jsonb_build_object('erro','Credencial MCP inválida ou revogada.'); end if;
 else
  select usuario_id,dispositivo_id,least(expira_em,limite_ate) into usuario,dispositivo,limite_credencial from public.pair_sessoes
   where id=cred_id and loja_id=p_loja and recurso='conector-mcp'
     and oauth_cliente_hash is not null and revogado_em is null
     and expira_em>clock_timestamp() and limite_ate>clock_timestamp()
     and 'mcp:propor'=any(escopos) for share;
  if not found then return jsonb_build_object('erro','Sessão OAuth inválida ou revogada.'); end if;
  perform 1 from public.pair_dispositivos where id=dispositivo and loja_id=p_loja and revogado_em is null for share;
  if not found then return jsonb_build_object('erro','Dispositivo revogado.'); end if;
 end if;
 perform 1 from public.usuarios_loja where loja_id=p_loja and user_id=usuario and papel='lojista' for share;
 if not found then return jsonb_build_object('erro','Autorização do lojista revogada.'); end if;
 perform 1 from public.usuarios_loja where loja_id=p_loja and user_id=t.mcp_autorizado_por and papel='lojista' for share;
 if not found then return jsonb_build_object('erro','Consentimento da tarefa não está vigente.'); end if;
 concessao:=private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,p_produto,null);
 if concessao is null then return jsonb_build_object('erro','Concessão específica ausente, expirada ou revogada.'); end if;
 if exists(select 1 from public.produtos q where q.loja_id=p_loja and q.id<>p_produto and
 (q.bling_id=p.bling_id or (q.situacao='A' and (upper(btrim(q.sku))=upper(btrim(p.sku)) or (private.mcp_gtin_valido(p.gtin) and private.mcp_gtin_valido(q.gtin) and lpad(btrim(q.gtin),14,'0')=lpad(btrim(p.gtin),14,'0')))))) then
  return jsonb_build_object('erro','Identidade física duplicada no espelho.'); end if;
 select valido_ate,campos into limite_concessao,campos_concessao from private.mcp_concessoes where id=concessao;
 instante:=clock_timestamp();
 if limite_concessao is null or limite_concessao<=instante then return jsonb_build_object('erro','Concessão expirada.'); end if;
 if limite_credencial is null or limite_credencial<=instante then return jsonb_build_object('erro','Credencial expirada.'); end if;
 if p_tentativa is null and not private.mcp_concessao_cota(concessao,p_produto) then return jsonb_build_object('erro','Limite diário atingido.'); end if;
 if exists(select 1 from public.enriquecimento_tarefas where loja_id=p_loja and id<>p_tarefa and status='reivindicada' and (lease_ate is null or lease_ate>instante) and (tipo='mcp:cadastro' or tipo like 'mcp:cadastro:%')) then
  return jsonb_build_object('erro','Loja possui outra reserva MCP vigente; aguarde encerramento.');
 end if;
 if t.status='reivindicada' and t.lease_por=p_dono and t.lease_ate>instante then
  if t.lease_ate>least(limite_concessao,limite_credencial) then return jsonb_build_object('erro','Reserva excede concessão ou credencial vigente.'); end if;
  prazo:=t.lease_ate;
 elsif p_tentativa is null and t.tentativas<3 and (t.status='na_fila' or (t.status='reivindicada' and t.lease_ate<=instante)) then
  prazo:=least(instante+interval '30 minutes',limite_concessao,limite_credencial);
  update public.enriquecimento_tarefas set status='reivindicada',lease_por=p_dono,lease_ate=prazo,tentativas=tentativas+1,mcp_sku_reservado=p.sku,mcp_bling_id_reservado=p.bling_id::text
  where id=t.id and loja_id=p_loja and produto_id=p_produto returning * into t;
 else
  return jsonb_build_object('erro','Tarefa indisponível, encerrada ou reservada.');
 end if;
 if p_tentativa is null then
  insert into private.mcp_concessao_consumos(loja_id,agente,dia,produto_id,concessao_id) values(p_loja,p_dono,(now() at time zone 'America/Sao_Paulo')::date,p_produto,concessao) on conflict do nothing;
 end if;
 return jsonb_build_object('ok',true,'contrato_aplicacao','meta-c2-recibo-v1','campos_autorizados',to_jsonb(campos_concessao),'vazio',false,'tarefa_id',t.id,'tipo',t.tipo,'tentativa',t.tentativas,'prazo_em',prazo,
 'produto',jsonb_build_object('id',p.id,'bling_id',p.bling_id,'sku',p.sku,'nome',p.nome,'situacao',p.situacao,'taxonomia_no_id',p.taxonomia_no_id,'sincronizado_em',p.sincronizado_em),
 'orientacao','Conferir identidade no Bling; somente propostas com fontes. Nunca alterar ERP, preço, estoque ou publicar.');
end $$;

create or replace function public.mcp_propor_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_operacao text,p_args jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int; resultado jsonb; midia uuid; autor uuid; caminho text; campo_concessao text; evidencia jsonb; aplicacao_id uuid; valor_descricao jsonb; consentidor uuid; v_recibo jsonb; v_recibos int; v_id_anterior uuid;
begin
 -- Alias versionado interno; mesma RPC/autoridade e escopo canônico.
 -- Um banco anterior recusa a operação desconhecida em vez de descartar metadados.
 if p_operacao='aplicacao_propor_meta_c2' then p_operacao:='aplicacao_propor';end if;
 produto:=(p_args->>'p_produto')::uuid;
 if produto is null or p_dono is null or p_args->>'p_loja' is distinct from p_loja::text then
  return jsonb_build_object('erro','Identidade da proposta inválida.');
 end if;
 -- O fluxo MCP não aceita mais propostas avulsas; a identidade vem da
 -- reserva individual e do snapshot físico, nunca de uma busca por SKU.
 if p_tarefa is null or p_tentativa is null or p_tentativa not between 1 and 3 then
  return jsonb_build_object('erro','Informe tarefa_id e tentativa da reserva autorizada.');
 end if;
 select sku into sku_atual from public.produtos where loja_id=p_loja and id=produto;
 reserva:=public.mcp_reservar_tarefa_individual(p_loja,p_dono,p_tarefa,produto,sku_atual,p_tentativa,false);
 if reserva->>'ok' is distinct from 'true' then return reserva; end if;
 -- A RPC acima detém os locks da loja/produto/pausa/credencial e da tarefa
 -- até o commit. Confirmar snapshot completo mesmo para reservas legadas.
 if not exists(
  select 1 from public.enriquecimento_tarefas t
  join public.produtos p on p.id=t.produto_id and p.loja_id=t.loja_id
  where t.loja_id=p_loja and t.id=p_tarefa and t.produto_id=produto
   and t.status='reivindicada' and t.lease_por=p_dono and t.tentativas=p_tentativa
   and t.lease_ate>clock_timestamp() and p.situacao='A'
   and nullif(btrim(t.mcp_bling_id_reservado),'') is not null
   and t.mcp_sku_reservado=p.sku and t.mcp_bling_id_reservado=p.bling_id::text
   and (not(p_args ? 'p_bling_id') or p_args->>'p_bling_id'=p.bling_id::text)
   and (not(p_args ? 'p_sku') or p_args->>'p_sku'=p.sku)
 ) then return jsonb_build_object('erro','Identidade física reservada divergente ou incompleta.'); end if;
 campo_concessao:=private.mcp_concessao_campo(p_operacao,p_args);
 if campo_concessao is null or private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,produto,campo_concessao) is null then
  return jsonb_build_object('erro','Campo não autorizado pela concessão.');
 end if;
 if p_operacao in ('enriquecimento_propor','codigo_propor','aplicacao_propor','bula_propor') and
  (jsonb_typeof(p_args->'p_fonte') is distinct from 'string' or not private.mcp_fonte_valida(p_args->>'p_fonte')) then
  return jsonb_build_object('erro','fonte_invalida');
 end if;
 if p_operacao in ('enriquecimento_propor','codigo_propor','aplicacao_propor') then
  if jsonb_typeof(p_args->'p_confianca') is distinct from 'number' then return jsonb_build_object('erro','confianca_invalida'); end if;
  if (p_args->>'p_confianca')::numeric not between 0 and 1 then return jsonb_build_object('erro','confianca_invalida'); end if;
 end if;
 -- C1 da #555: OEM aprovado ou evidência OEM da MESMA tentativa, com fonte válida.
 -- Escopo cruzado sozinho não prova equivalência. O rascunho continua a_confirmar.
 if campo_concessao='codigo:cruzado' then
  perform 1 from public.produto_codigos c where c.loja_id=p_loja and c.produto_id=produto and c.tipo='oem'
   and private.mcp_fonte_valida(c.fonte)
   and (c.status='aprovado' or (c.status='a_confirmar' and c.mcp_tarefa_id=p_tarefa and c.mcp_tentativa=p_tentativa and c.mcp_agente=p_dono))
   for share;
  if not found then return jsonb_build_object('erro','sem_oem_comprovado');end if;
 end if;
 -- C2/C4: congelar evidência e ausência de contraindicações até o commit.
 -- Candidato conservador: NOWAIT recusa contenção, sem elevar timeout.
 -- A granularidade destes locks ainda deve passar concorrência entre lojas.
 if campo_concessao in ('aplicacao:individual','campo:descricao_curta','campo:descricao_longa') then
  lock table public.produto_aplicacoes,public.produto_enriquecimento in share row exclusive mode nowait;
  lock table public.fontes,public.produto_codigos,public.marcas,public.produto_bula,public.peca_contraindicacoes,public.pecas_ref,public.produto_pecas_ref in share mode nowait;
  if campo_concessao='aplicacao:individual' then
   evidencia:=private.meta_aplicacao_evidencia(p_loja,produto,p_tarefa,p_tentativa,p_dono,p_args);
   if evidencia->>'estado' is distinct from 'evidencia_estruturada_a_confirmar' then return evidencia;end if;
   if evidencia->>'marca_id' is null or p_args->>'p_tipo_codigo' is distinct from 'oem' then
    return jsonb_build_object('erro','Aplicação exige marca aprovada e OEM conferido para persistir.');
   end if;
   if exists(select 1 from unnest(array['p_marca','p_modelo','p_versao','p_motorizacao','p_codigo']) k where length(p_args->>k)>120 or p_args->>k~'[[:cntrl:]]') then
    return jsonb_build_object('erro','atributo_individual_invalido');
   end if;
   select t.mcp_autorizado_por into consentidor from public.enriquecimento_tarefas t where t.loja_id=p_loja and t.id=p_tarefa and t.produto_id=produto;
  else
   begin valor_descricao:=(p_args->>'p_valor')::jsonb; exception when invalid_text_representation then return jsonb_build_object('erro','descricao_invalida');end;
   if jsonb_typeof(valor_descricao) is distinct from 'string' or not private.meta_descricao_fiel(p_loja,produto,p_args->>'p_campo',valor_descricao#>>'{}',p_args->>'p_fonte') then
    return jsonb_build_object('erro','descricao_sem_fato_aprovado');
   end if;
  end if;
 end if;
 -- Revalidação após os locks de evidência, antes de qualquer gravação.
 if private.mcp_concessao_vigente(p_loja,p_dono,p_tarefa,produto,campo_concessao) is null then
  return jsonb_build_object('erro','Concessão expirou ou foi revogada.');
 end if;
 -- Idempotência C2: compara recibo canônico, não hash fornecido pelo agente.
 -- Revalidação de concessão, evidência e identidade já ocorreu acima.
 if p_operacao='aplicacao_propor' then
  v_recibo:=jsonb_build_object('produto_id',produto,'tentativa',p_tentativa,'agente',p_dono,'fonte_id',evidencia->'fonte_id',
    'marca',p_args->'p_marca','modelo',p_args->'p_modelo','versao',p_args->'p_versao','motor',p_args->'p_motorizacao',
    'tipo_ano',p_args->'p_tipo_ano','ano_inicial',p_args->'p_ano_inicial','ano_final',p_args->'p_ano_final',
    'em_producao',p_args->'p_em_producao','regime',p_args->'p_regime','mercado',p_args->'p_mercado',
    'codigo_oem',evidencia->'codigo','base',p_args->'p_base','fonte_data',p_args->'p_fonte_data','localizador',p_args->'p_fonte','confianca_solicitada',p_args->'p_confianca');
  select count(*) into v_recibos from public.agente_chamadas_ferramenta h
   where h.loja_id=p_loja and h.tarefa_id=p_tarefa and h.ferramenta='conecta.aplicacao.evidencia'
   and h.decisao='permitida' and h.entrada=v_recibo;
  if v_recibos>1 then return jsonb_build_object('erro','recibos_duplicados_revisao');end if;
  if v_recibos=1 then
   select (h.saida->>'aplicacao_id')::uuid into v_id_anterior from public.agente_chamadas_ferramenta h
    where h.loja_id=p_loja and h.tarefa_id=p_tarefa and h.ferramenta='conecta.aplicacao.evidencia'
    and h.decisao='permitida' and h.entrada=v_recibo;
   if exists(select 1 from public.produto_aplicacoes x where x.id=v_id_anterior
    and x.loja_id=p_loja and x.produto_id=produto and x.mcp_tarefa_id=p_tarefa and x.mcp_tentativa=p_tentativa and x.mcp_agente=p_dono
    and x.status='a_confirmar' and x.pagina_indexavel=false
    and x.marca_veiculo_id=(evidencia->>'marca_id')::uuid and x.modelo=p_args->>'p_modelo' and x.motorizacao=p_args->>'p_motorizacao'
    and x.ano_inicial=(p_args->>'p_ano_inicial')::int and x.ano_final is not distinct from (p_args->>'p_ano_final')::int
    and x.codigo_oem=evidencia->>'codigo' and x.fonte=p_args->>'p_fonte'
    and x.confianca=round((evidencia->>'confianca_maxima')::numeric,2)) then
    return jsonb_build_object('ok',true,'gravadas',0,'repetida',true,'aplicacao_id',v_id_anterior);
   end if;
   return jsonb_build_object('erro','recibo_ou_aplicacao_divergente_revisao');
  end if;
  -- A projeção existente não distingue versão/mercado; não duplicar a mesma
  -- linha visível por mudança de evidência, tentativa ou versão sem revisão.
  if exists(select 1 from public.produto_aplicacoes x where x.loja_id=p_loja and x.produto_id=produto
   and x.marca_veiculo_id=(evidencia->>'marca_id')::uuid and lower(btrim(x.modelo))=lower(btrim(p_args->>'p_modelo'))
   and lower(btrim(x.motorizacao))=lower(btrim(p_args->>'p_motorizacao'))
   and x.ano_inicial=(p_args->>'p_ano_inicial')::int and x.ano_final is not distinct from (p_args->>'p_ano_final')::int
   and upper(btrim(x.codigo_oem))=upper(btrim(evidencia->>'codigo'))) then
   return jsonb_build_object('erro','aplicacao_existente_revisao_de_evidencia');
  end if;
 end if;
 begin -- subtransação: nenhuma linha pode sobreviver sem atribuição
 perform set_config('conecta.mcp_proposta',jsonb_build_object('loja',p_loja,'produto',produto,'tarefa',p_tarefa,'tentativa',p_tentativa,'agente',p_dono)::text,true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 case p_operacao
 when 'enriquecimento_propor' then
  perform public.enriquecimento_propor(p_loja,produto,p_args->>'p_campo',(p_args->>'p_valor')::jsonb,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'codigo_propor' then
  perform public.codigo_propor(p_loja,produto,p_args->>'p_tipo',p_args->>'p_valor',p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'aplicacao_propor' then
  -- Grava aplicação pendente e recibo estruturado no histórico imutável existente.
  -- Nenhum metadado privado novo na tabela com projeção pública.
  insert into public.produto_aplicacoes(loja_id,produto_id,marca_veiculo_id,modelo,motorizacao,ano_inicial,ano_final,codigo_oem,fonte,coletado_em,confianca,status)
  values(p_loja,produto,(evidencia->>'marca_id')::uuid,p_args->>'p_modelo',p_args->>'p_motorizacao',(p_args->>'p_ano_inicial')::int,(p_args->>'p_ano_final')::int,evidencia->>'codigo',p_args->>'p_fonte',clock_timestamp(),(evidencia->>'confianca_maxima')::numeric,'a_confirmar')
  returning id into aplicacao_id;
  perform public.agente_chamada_registrar(p_loja,'gateway_mcp',null,p_tarefa,consentidor,
   case when split_part(p_dono,':',1)='mcp' then split_part(p_dono,':',2)::uuid else null end,
   'conecta.aplicacao.evidencia',null,'permitida','Recibo de proposta pendente; não homologada',
   v_recibo,
   jsonb_build_object('aplicacao_id',aplicacao_id,'status','a_confirmar','confronto_fisico',evidencia->'confronto_fisico',
    'confianca_maxima',evidencia->'confianca_maxima','finalidade_fonte',evidencia->'finalidade_fonte','fonte_conteudo_verificado',false,'aprovacao_automatica',false),null);
 when 'imagem_propor' then
  if coalesce(p_args->>'p_url','') not like 'https://%' or coalesce(p_args->>'p_pagina','') not like 'https://%'
    or p_args->>'p_url'=p_args->>'p_pagina' or nullif(btrim(p_args->>'p_origem'),'') is null then
   raise exception 'Imagem exige página de origem distinta e HTTPS' using errcode='22023';
  end if;
  if coalesce(p_args->>'p_sha256','') !~ '^[0-9a-f]{64}$' or coalesce(p_args->>'p_mime','') not in ('image/png','image/jpeg','image/webp')
   or coalesce((p_args->>'p_bytes')::int,0) not between 1 and 8388608
   or coalesce((p_args->>'p_largura')::int,0) not between 1 and 12000
   or coalesce((p_args->>'p_altura')::int,0) not between 1 and 12000 then raise exception 'Original não conferido' using errcode='22023'; end if;
  insert into public.produto_imagens(loja_id,produto_id,url,tipo,origem,cruzamento_tipo,cruzamento_valor,url_original,aprovada,ordem,largura_px,altura_px,arquivo_original_sha256,arquivo_original_bytes,arquivo_original_mime)
  values(p_loja,produto,p_args->>'p_url','ilustrativa',p_args->>'p_origem','sku',sku_atual,p_args->>'p_pagina',false,
   coalesce((select max(ordem)+1 from public.produto_imagens where produto_id=produto and loja_id=p_loja),0),(p_args->>'p_largura')::int,(p_args->>'p_altura')::int,p_args->>'p_sha256',(p_args->>'p_bytes')::int,p_args->>'p_mime')
  returning id into midia;
 when 'bula_propor' then
  -- Serializa inclusive criação concorrente; nunca sobrescrever bula aprovada.
  lock table public.produto_bula in share row exclusive mode;
  resultado:=public.bula_propor(p_loja,produto,p_args->'p_medidas',array(select jsonb_array_elements_text(coalesce(p_args->'p_contra','[]'::jsonb))),p_args->>'p_fonte');
  if resultado->>'ok' is distinct from 'true' then
   perform set_config('conecta.mcp_proposta','',true); perform set_config('conecta.mcp_gravacoes','0',true);
   return resultado;
  end if;
 when 'midia_privada_propor' then
  if split_part(p_dono,':',1)='mcp' then
   select criada_por into autor from public.loja_mcp_chaves where id=split_part(p_dono,':',2)::uuid and loja_id=p_loja;
  else
   select usuario_id into autor from public.pair_sessoes where id=split_part(p_dono,':',2)::uuid and loja_id=p_loja;
  end if;
  caminho:=p_args->>'p_storage_path';
  if autor is null or caminho is null or caminho !~ ('^mcp-midias/'||p_loja::text||'/[0-9a-f-]{36}[.](png|jpg|webp)$')
    or nullif(btrim(p_args->>'p_origem'),'') is null
    or (case p_args->>'p_mime' when 'image/png' then right(caminho,4)='.png' when 'image/jpeg' then right(caminho,4)='.jpg' when 'image/webp' then right(caminho,5)='.webp' else false end) is distinct from true
  then raise exception 'Identidade de mídia inválida' using errcode='22023'; end if;
  if (p_args->>'p_finalidade')='banner' and (p_args->>'p_modo') is distinct from 'institucional' then
   if (p_args->>'p_modo') is distinct from 'por_veiculo' then raise exception 'Modo do banner inválido' using errcode='22023'; end if;
   perform 1 from public.produto_aplicacoes where id=(p_args->>'p_aplicacao_id')::uuid and loja_id=p_loja and produto_id=produto
     and status='aprovado' and pagina_indexavel=true and nullif(pagina_slug,'') is not null for share;
   if not found then raise exception 'Aplicação do banner não aprovada' using errcode='22023'; end if;
  elsif p_args->>'p_aplicacao_id' is not null then raise exception 'Vínculo de aplicação indevido' using errcode='22023';
  end if;
  -- A Edge Function envia metadados do arquivo já verificado e armazenado.
  insert into public.conecta_midia_pendentes(loja_id,produto_id,criado_por,sku,finalidade,status,aplicacao_id,titulo,origem,direitos_declarados,nome_arquivo,storage_bucket,storage_path,sha256,mime,tamanho_bytes,largura_px,altura_px)
  values(p_loja,produto,autor,sku_atual,p_args->>'p_finalidade','a_confirmar',(p_args->>'p_aplicacao_id')::uuid,p_args->>'p_titulo',p_args->>'p_origem',coalesce(p_args->>'p_direitos','a_confirmar'),p_args->>'p_nome_arquivo','agente-anexos',caminho,p_args->>'p_sha256',p_args->>'p_mime',(p_args->>'p_bytes')::int,(p_args->>'p_largura')::int,(p_args->>'p_altura')::int)
  returning id into midia;
 else raise exception 'Operação não autorizada' using errcode='42501';
 end case;
 n:=current_setting('conecta.mcp_gravacoes')::int;
 perform set_config('conecta.mcp_proposta','',true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 if n=0 then raise exception 'Nenhuma proposta atribuída' using errcode='PZ001'; end if;
 return jsonb_build_object('ok',true,'gravadas',n,'midia_id',midia)||case when aplicacao_id is null then '{}'::jsonb else jsonb_build_object('aplicacao_id',aplicacao_id) end;
 exception when sqlstate 'PZ001' then
  perform set_config('conecta.mcp_proposta','',true); perform set_config('conecta.mcp_gravacoes','0',true);
  return jsonb_build_object('erro','Nenhuma proposta nova atribuída; operação revertida.');
 end;
end $$;
