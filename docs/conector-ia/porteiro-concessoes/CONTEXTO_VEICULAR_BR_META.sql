-- [PROMOVIDA EM 2026-12-06 — META P1] Este arquivo deixou de ser minuta aplicável.
-- A fonte viva passou a ser supabase/migrations/20261206100000_meta_p1_inteligencia_automotiva_efetiva.sql,
-- que contem esta copia verbatim. NAO aplicar este arquivo diretamente: colide com a funcao ja efetiva.
-- Mantido como registro historico e rastreabilidade da decisao.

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
