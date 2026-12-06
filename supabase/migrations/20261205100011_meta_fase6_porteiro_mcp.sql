-- META Fase 6 — reconciliação com a infraestrutura operacional existente.
-- Candidata ainda em Draft. Não executar em banco hospedado.
-- Não criar nano_fila, mcp_escopos, porteiro_regras ou porteiro_resultados:
-- a fila enriquecimento_tarefas, a reserva individual, o Policy Engine e
-- o registro único de ferramentas são as autoridades já implementadas.
-- Não executar SQL proveniente de regras configuráveis ou cadastrar escopos comerciais.
-- Se a versão experimental já tiver sido aplicada em outro ambiente, exigir
-- inventário de dependências e migração de retirada separada; não apagar dados.
do $meta_fase6_reuso$
begin
 if to_regclass('public.enriquecimento_tarefas') is null
 or to_regclass('public.loja_mcp_chaves') is null
 or to_regclass('public.pair_sessoes') is null
 or to_regclass('public.produto_automacao') is null
 or to_regclass('public.produto_travas') is null
 or to_regprocedure('public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,integer,boolean)') is null
 then raise exception 'Infraestrutura canônica do Porteiro ausente; interromper migration'; end if;
 if to_regclass('public.nano_fila') is not null
 or to_regclass('public.mcp_escopos') is not null
 or to_regclass('public.porteiro_regras') is not null
 or to_regclass('public.porteiro_resultados') is not null
 then raise exception 'Estruturas experimentais preexistentes; revisão humana obrigatória'; end if;
end $meta_fase6_reuso$;

-- O gateway existente lê estas três especificações físicas explicitamente.
-- Alinhar a lista fechada de campos do banco, sem abrir prefixos genéricos,
-- preço, estoque, custo, fornecedor, fiscal, aprovação ou publicação.
alter table public.produto_enriquecimento
 drop constraint produto_enriquecimento_campo_valido,
 add constraint produto_enriquecimento_campo_valido check (campo in (
 'marca_peca','descricao_curta','descricao_longa','peso_kg','dimensoes',
 'categoria_sugerida','ncm_sugerido','espec:codigo_motor','espec:valvulas','espec:norma_euro'
 ));

-- DOWN: a reversão desta lista fechada exige que não haja linhas nos três
-- campos adicionais. Não excluir ou renomear evidências para forçar rollback.
-- Nenhuma fila ou autoridade nova foi criada.

-- META: fortalecer apenas o portão de proposta MCP existente, preservando sua
-- assinatura, security invoker e privilégios. Sem alteração de RPCs avulsas
-- dos demais fluxos autenticados. A reversão requer revisão do contrato anterior.
-- Atribuição dos rascunhos de mídia e bula à fila existente, sem nova fila.
alter table public.produto_imagens add column mcp_tarefa_id uuid, add column mcp_tentativa int, add column mcp_agente text;
alter table public.produto_bula add column mcp_tarefa_id uuid, add column mcp_tentativa int, add column mcp_agente text;
alter table public.conecta_midia_pendentes add column mcp_tarefa_id uuid, add column mcp_tentativa int, add column mcp_agente text;
create function private.meta_atribuir_midia_bula() returns trigger
language plpgsql set search_path='' as $meta_attr$
declare ctx jsonb:=nullif(current_setting('conecta.mcp_proposta',true),'')::jsonb; v jsonb:=to_jsonb(new); pendente boolean;
begin
 new.mcp_tarefa_id:=null; new.mcp_tentativa:=null; new.mcp_agente:=null;
 pendente:=case tg_table_name
 when 'produto_imagens' then v->>'aprovada'='false' and nullif(btrim(v->>'origem'),'') is not null and nullif(btrim(v->>'url_original'),'') is not null
 when 'produto_bula' then v->>'status'='rascunho' and nullif(btrim(v->>'fonte'),'') is not null
 when 'conecta_midia_pendentes' then v->>'status'='a_confirmar' and nullif(btrim(v->>'origem'),'') is not null
 else false end;
 if ctx is not null and pendente and new.loja_id::text=ctx->>'loja' and new.produto_id::text=ctx->>'produto' then
  new.mcp_tarefa_id:=(ctx->>'tarefa')::uuid; new.mcp_tentativa:=(ctx->>'tentativa')::int; new.mcp_agente:=ctx->>'agente';
 end if;
 return new;
end $meta_attr$;
do $meta_triggers$ declare tab text; begin
 foreach tab in array array['produto_imagens','produto_bula','conecta_midia_pendentes'] loop
  execute format('create trigger %I before insert or update on public.%I for each row execute function private.meta_atribuir_midia_bula()',tab||'_meta_atribuicao',tab);
  execute format('create trigger %I after insert or update on public.%I for each row execute function private.mcp_contar_proposta()',tab||'_meta_contagem',tab);
 end loop;
end $meta_triggers$;

create or replace function public.mcp_propor_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_operacao text,p_args jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int; resultado jsonb; midia uuid; autor uuid; caminho text;
begin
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
 begin -- subtransação: nenhuma linha pode sobreviver sem atribuição
 perform set_config('conecta.mcp_proposta',jsonb_build_object('loja',p_loja,'produto',produto,'tarefa',p_tarefa,'tentativa',p_tentativa,'agente',p_dono)::text,true);
 perform set_config('conecta.mcp_gravacoes','0',true);
 case p_operacao
 when 'enriquecimento_propor' then
  perform public.enriquecimento_propor(p_loja,produto,p_args->>'p_campo',(p_args->>'p_valor')::jsonb,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'codigo_propor' then
  perform public.codigo_propor(p_loja,produto,p_args->>'p_tipo',p_args->>'p_valor',p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
 when 'aplicacao_propor' then
  perform public.aplicacao_propor(p_loja,produto,p_args->>'p_modelo',p_args->>'p_motorizacao',(p_args->>'p_ano_inicial')::int,(p_args->>'p_ano_final')::int,p_args->>'p_fonte',(p_args->>'p_confianca')::numeric);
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
 return jsonb_build_object('ok',true,'gravadas',n,'midia_id',midia);
 exception when sqlstate 'PZ001' then
  perform set_config('conecta.mcp_proposta','',true); perform set_config('conecta.mcp_gravacoes','0',true);
  return jsonb_build_object('erro','Nenhuma proposta nova atribuída; operação revertida.');
 end;
end $$;

-- Conclusão conta apenas rascunhos atuais da mesma tentativa, nunca aprovação.
create or replace function public.mcp_concluir_reserva(p_loja uuid,p_dono text,p_tarefa uuid,p_tentativa int,p_resultado text)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare produto uuid; sku_atual text; reserva jsonb; n int:=0; cont int; tab text; estado public.status_tarefa;
begin
 if p_tentativa is null or p_resultado is null or p_resultado not in ('propostas','bloqueado') then
  return jsonb_build_object('erro','Conclusão inválida.');
 end if;
 select t.produto_id,p.sku into produto,sku_atual from public.enriquecimento_tarefas t
 join public.produtos p on p.id=t.produto_id and p.loja_id=t.loja_id
 where t.id=p_tarefa and t.loja_id=p_loja;
 reserva:=public.mcp_reservar_tarefa_individual(p_loja,p_dono,p_tarefa,produto,sku_atual,p_tentativa,p_resultado='bloqueado');
 if reserva->>'ok' is distinct from 'true' then return reserva; end if;
 if p_resultado='propostas' then
  foreach tab in array array['produto_enriquecimento','produto_codigos','produto_aplicacoes'] loop
   -- Trava as evidências atuais, impedindo substituição concorrente antes da conclusão.
   execute format('select count(*) from (select id from public.%I where loja_id=$1 and produto_id=$2 and mcp_tarefa_id=$3 and mcp_tentativa=$4 and mcp_agente=$5 and status=''a_confirmar'' and nullif(btrim(fonte),'''') is not null for share) e',tab)
    into cont using p_loja,produto,p_tarefa,p_tentativa,p_dono;
   n:=n+cont;
  end loop;
  select count(*) into cont from (select id from public.produto_imagens where loja_id=p_loja and produto_id=produto and mcp_tarefa_id=p_tarefa and mcp_tentativa=p_tentativa and mcp_agente=p_dono and aprovada=false and removida_em is null and nullif(btrim(origem),'') is not null and nullif(btrim(url_original),'') is not null for share) i;
  n:=n+cont;
  select count(*) into cont from (select produto_id from public.produto_bula where loja_id=p_loja and produto_id=produto and mcp_tarefa_id=p_tarefa and mcp_tentativa=p_tentativa and mcp_agente=p_dono and status='rascunho' and nullif(btrim(fonte),'') is not null for share) b;
  n:=n+cont;
  select count(*) into cont from (select id from public.conecta_midia_pendentes where loja_id=p_loja and produto_id=produto and mcp_tarefa_id=p_tarefa and mcp_tentativa=p_tentativa and mcp_agente=p_dono and status='a_confirmar' and nullif(btrim(origem),'') is not null for share) m;
  n:=n+cont;
  if n=0 then return jsonb_build_object('erro','Nenhuma proposta vinculada à tentativa.'); end if;
 end if;
 estado:=case when p_resultado='propostas' then 'concluida'::public.status_tarefa else 'falhou'::public.status_tarefa end;
 update public.enriquecimento_tarefas set status=estado,concluido_em=clock_timestamp(),lease_ate=null,lease_por=null
 where id=p_tarefa and loja_id=p_loja and mcp_agente_autorizado=p_dono and lease_por=p_dono
  and status='reivindicada' and tentativas=p_tentativa and lease_ate>clock_timestamp();
 if not found then return jsonb_build_object('erro','Reserva mudou ou venceu.'); end if;
 return jsonb_build_object('ok',true,'tarefa_id',p_tarefa,'status',estado,'propostas_registradas',n,'cadastro_homologado',false);
end $$;
