\set ON_ERROR_STOP on
do $$begin if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;end$$;
begin;
-- META P1: a função deixou de ser criada aqui. Ela é EFETIVA no schema, aplicada por
-- 20261206100000_meta_p1_inteligencia_automotiva_efetiva.sql. Exigir sua presença é uma
-- afirmação mais forte que criá-la na transação do teste: prova integração, não só lógica.
do $efetiva$begin
 if to_regprocedure('private.meta_fonte_finalidade_br(uuid,text,text,text)') is null then
  raise exception 'FALHOU: private.meta_fonte_finalidade_br não está efetiva no schema (migration P1 ausente)';
 end if;
 if has_function_privilege('anon','private.meta_fonte_finalidade_br(uuid,text,text,text)','EXECUTE')
 or has_function_privilege('authenticated','private.meta_fonte_finalidade_br(uuid,text,text,text)','EXECUTE') then
  raise exception 'FALHOU: classificador de fontes exposto a anon/authenticated';
 end if;
end$efetiva$;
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
 ('18','outra','https://portaliq.mdic.gov.br/fixture','recall','campanha_seguranca','alerta_seguranca_a_conferir'),
 ('19','outra','https://www.fenabrave.org.br/fixture','fenabrave','estatistica_emplacamentos','estatistica_agregada'),
 ('20','outra','https://fipe.org.br/fixture','fipe','identificador_comercial_veiculo','identidade_veicular_a_conferir'),
 ('21','base_licenciada','https://www.tecalliance.net/fixture','tecdoc','identificador_veicular_externo','base_tecnica_licenciada_a_atestar'),
 ('22','base_licenciada','https://www.autocare.org/fixture','aces','identificador_veicular_externo','base_tecnica_licenciada_a_atestar'),
 ('23','base_licenciada','https://www.autocare.org/fixture','pies','identidade_gtin','dados_produto_licenciados_a_conferir'),
 ('24','base_licenciada','https://www.jato.com/fixture','jato','ficha_tecnica','identidade_veicular_licenciada_a_conferir'),
 ('25','base_licenciada','https://molicar.com.br/fixture','molicar','ficha_tecnica','identidade_veicular_licenciada_a_conferir'),
 ('26','base_licenciada','https://www.kbb.com.br/fixture','kbb','identificador_comercial_veiculo','identidade_veicular_licenciada_a_conferir')
 ) t(n,tipo,url,canal,fato,categoria) loop
  id_f:=('fa659000-0000-0000-0000-0000000000'||x.n)::uuid;
  insert into public.fontes(id,tipo,titulo,url,mercado,licenciada) values(id_f,x.tipo,'Fixture META 659',x.url,'BR',x.tipo='base_licenciada');
  r:=private.meta_fonte_finalidade_br(id_f,x.canal,x.fato,x.url);
  if r->>'estado' is distinct from 'classificacao_a_confirmar' or r->>'categoria' is distinct from x.categoria
   or r->>'prova_aplicacao' is distinct from 'false' or r->>'homologada' is distinct from 'false'
   or r->>'conteudo_verificado' is distinct from 'false' then raise exception 'Classificação %: %',x.n,r;end if;
  if x.canal not in ('epc_oem','fabricante','tecdoc','aces') and private.meta_fonte_finalidade_br(id_f,x.canal,'aplicacao_peca',x.url)->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'Fonte % promovida a prova de aplicação',x.n;end if;
  if private.meta_fonte_finalidade_br(id_f,x.canal,x.fato,'localizador não registrado')->>'estado' is distinct from 'fonte_nao_conferida' then raise exception 'Localizador divergente aceito';end if;
 end loop;
 -- B2B e B2C são dois canais comerciais distintos na mesma classe.
 -- A matriz original tem 26 linhas; acrescentar contraprova do alias B2B.
 id_f:='fa659000-0000-0000-0000-000000000012';
 r:=private.meta_fonte_finalidade_br(id_f,'b2b','referencia_comercial','https://varejo.example/fixture');
 if r->>'categoria' is distinct from 'comercial_a_conferir' or r->>'prova_aplicacao' is distinct from 'false'
 or private.meta_fonte_finalidade_br(id_f,'b2b','aplicacao_peca','https://varejo.example/fixture')->>'estado' is distinct from 'finalidade_nao_sustentada'
 then raise exception 'B2B elevado indevidamente';end if;
 raise notice 'ok META finalidade BR: 26 fixtures + canal B2B, sem elevar autoridade, conteúdo ou homologação';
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
 update public.fontes set licenciada=false where id='fa659000-0000-0000-0000-000000000021';
 if private.meta_fonte_finalidade_br('fa659000-0000-0000-0000-000000000021','tecdoc','identificador_veicular_externo','https://www.tecalliance.net/fixture')->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'TecDoc sem licença aceito';end if;
 if private.meta_fonte_finalidade_br('fa659000-0000-0000-0000-000000000019','fenabrave','estatistica_frota','https://www.fenabrave.org.br/fixture')->>'estado' is distinct from 'finalidade_nao_sustentada' then raise exception 'Emplacamento confundido com frota';end if;
 raise notice 'ok META identificadores externos: licença, finalidade e distinção de emplacamentos/frota';
end $teste$;
rollback;
