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
