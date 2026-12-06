\set ON_ERROR_STOP on
do $$begin if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;end$$;
begin;
\ir ../../docs/conector-ia/porteiro-concessoes/FONTE_FINALIDADE_BR_META.sql
-- Somente fontes sintéticas. Nenhum certificado real declarado.
do $teste$
declare x record; id_f uuid; r jsonb;
begin
 for x in select * from (values
 ('01','homologacao','https://registro.inmetro.gov.br/consulta/','inmetro','conformidade_produto','regulatoria_especifica'),
 ('02','homologacao','https://dados.transportes.gov.br/dataset/fixture','senatran','homologacao_versao','regulatoria_especifica'),
 ('03','homologacao','https://www.gov.br/ibama/fixture','ibama','configuracao_emissoes','regulatoria_especifica'),
 ('04','associacao_padrao','https://www.abntcatalogo.com.br/fixture','abnt','requisito_normativo','normativa'),
 ('05','outra','https://www.gov.br/inmetro/fixture','rble','escopo_acreditacao','acreditacao'),
 ('06','outra','https://lab.example/fixture','laboratorio','resultado_ensaio','ensaio_a_verificar'),
 ('07','outra','https://www.latinncap.com/po/fixture','latinncap','seguranca_veiculo_testado','ensaio_a_verificar'),
 ('08','outra','https://quatrorodas.abril.com.br/fixture','imprensa','ficha_tecnica','corroboracao_editorial'),
 ('09','epc','https://epc.example/fixture','epc_oem','aplicacao_peca','tecnica_a_atestar'),
 ('10','doc_fabricante_componente','https://fabricante.example/fixture','fabricante','codigo_fabricante','tecnica_a_atestar'),
 ('11','doc_importador','https://importador.example/fixture','importador','referencia_comercial','comercial_a_conferir'),
 ('12','catalogo_comercial','https://varejo.example/fixture','b2c','referencia_comercial','comercial_a_conferir'),
 ('13','outra','https://verifiedbygs1.gs1br.org/fixture','gs1','identidade_gtin','identidade_comercial_a_conferir'),
 ('14','outra','https://moc.sped.fazenda.pr.gov.br/fixture','ccg','situacao_cadastral_gtin','cadastro_fiscal_consultivo'),
 ('15','outra','https://www.gov.br/inpi/fixture','inpi','titularidade_marca','propriedade_industrial_a_conferir'),
 ('16','homologacao','https://www.gov.br/anp/fixture','anp','registro_lubrificante','regulatoria_especifica'),
 ('17','outra','https://dados.transportes.gov.br/fixture','frota_senatran','estatistica_frota','estatistica_agregada'),
 ('18','outra','https://portaliq.mdic.gov.br/fixture','recall','campanha_seguranca','alerta_seguranca_a_conferir')
 ) t(n,tipo,url,canal,fato,categoria) loop
  id_f:=('fa659000-0000-0000-0000-0000000000'||x.n)::uuid;
  insert into public.fontes(id,tipo,titulo,url,mercado) values(id_f,x.tipo,'Fixture META 659',x.url,'BR');
  r:=private.meta_fonte_finalidade_br(id_f,x.canal,x.fato,x.url);
  if r->>'estado' is distinct from 'classificacao_a_confirmar' or r->>'categoria' is distinct from x.categoria
   or r->>'prova_aplicacao' is distinct from 'false' or r->>'homologada' is distinct from 'false'
   or r->>'conteudo_verificado' is distinct from 'false' then raise exception 'Classificação %: %',x.n,r;end if;
  if x.canal not in ('epc_oem','fabricante') and private.meta_fonte_finalidade_br(id_f,x.canal,'aplicacao_peca',x.url)->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'Fonte % promovida a prova de aplicação',x.n;end if;
  if private.meta_fonte_finalidade_br(id_f,x.canal,x.fato,'localizador não registrado')->>'estado' is distinct from 'fonte_nao_conferida' then raise exception 'Localizador divergente aceito';end if;
 end loop;
 raise notice 'ok META finalidade BR: dezoito canais classificados sem elevar autoridade, conteúdo ou homologação';
 update public.fontes set url='https://registro.inmetro.gov.br.example/consulta/' where id='fa659000-0000-0000-0000-000000000001';
 if private.meta_fonte_finalidade_br('fa659000-0000-0000-0000-000000000001','inmetro','conformidade_produto','https://registro.inmetro.gov.br.example/consulta/')->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'Host imitador aceito';end if;
 update public.fontes set mercado='US' where id='fa659000-0000-0000-0000-000000000008';
 if private.meta_fonte_finalidade_br('fa659000-0000-0000-0000-000000000008','imprensa','ficha_tecnica','https://quatrorodas.abril.com.br/fixture')->>'estado' is distinct from 'fonte_nao_conferida' then raise exception 'Mercado divergente aceito';end if;
 if has_function_privilege('anon','private.meta_fonte_finalidade_br(uuid,text,text,text)','execute') or has_function_privilege('authenticated','private.meta_fonte_finalidade_br(uuid,text,text,text)','execute') then raise exception 'Função exposta';end if;
 raise notice 'ok META finalidade BR: host imitador, mercado estrangeiro e ACL recusados';

 if private.meta_fonte_finalidade_br('fa659000-0000-0000-0000-000000000013','gs1','fabricante_fisico','https://verifiedbygs1.gs1br.org/fixture')->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'GTIN virou prova de fabricante físico';end if;
 update public.fontes set tipo='base_licenciada',licenciada=false where id='fa659000-0000-0000-0000-000000000013';
 if private.meta_fonte_finalidade_br('fa659000-0000-0000-0000-000000000013','gs1','identidade_gtin','https://verifiedbygs1.gs1br.org/fixture')->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'Base GS1 sem licença aceita';end if;
 update public.fontes set tipo='outra',url='https://verifiedbygs1.gs1br.org.example/fixture' where id='fa659000-0000-0000-0000-000000000013';
 if private.meta_fonte_finalidade_br('fa659000-0000-0000-0000-000000000013','gs1','identidade_gtin','https://verifiedbygs1.gs1br.org.example/fixture')->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'Host GS1 imitador aceito';end if;
 raise notice 'ok META GS1: fabricante físico, licença e host indevidos recusados';
end $teste$;
rollback;
