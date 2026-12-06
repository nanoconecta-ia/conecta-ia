\set ON_ERROR_STOP on
do $$begin if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;end$$;
begin;
-- META P1: função EFETIVA no schema por 20261206100000_meta_p1_inteligencia_automotiva_efetiva.sql.
do $efetiva$begin
 if to_regprocedure('private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb)') is null then
  raise exception 'FALHOU: private.meta_contexto_veicular_br não está efetiva no schema (migration P1 ausente)';
 end if;
 if has_function_privilege('anon','private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb)','EXECUTE')
 or has_function_privilege('authenticated','private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb)','EXECUTE') then
  raise exception 'FALHOU: genealogia veicular exposta a anon/authenticated';
 end if;
end$efetiva$;
-- Fixtures inteiramente sintéticas: não são dados VW/Fiat/GM/CAOA reais.
do $teste$
declare
 ma uuid:='fa658000-0000-0000-0000-000000000001'; mb uuid:='fa658000-0000-0000-0000-000000000002';
 mo uuid:='fa658000-0000-0000-0000-000000000003'; mo2 uuid:='fa658000-0000-0000-0000-000000000004';
 g uuid:='fa658000-0000-0000-0000-000000000005'; g2 uuid:='fa658000-0000-0000-0000-000000000006';
 v uuid:='fa658000-0000-0000-0000-000000000007'; v2 uuid:='fa658000-0000-0000-0000-000000000008';
 fam uuid:='fa658000-0000-0000-0000-000000000009'; m1 uuid:='fa658000-0000-0000-0000-000000000010';
 m2 uuid:='fa658000-0000-0000-0000-000000000011'; f uuid:='fa658000-0000-0000-0000-000000000012';
 ei uuid:='fa658000-0000-0000-0000-000000000013'; ef uuid:='fa658000-0000-0000-0000-000000000014';
 fi uuid:='fa658000-0000-0000-0000-000000000015'; ff uuid:='fa658000-0000-0000-0000-000000000016';
 e2i uuid:='fa658000-0000-0000-0000-000000000017'; e2f uuid:='fa658000-0000-0000-0000-000000000018';
 m3 uuid:='fa658000-0000-0000-0000-000000000019';
 fato jsonb; outro jsonb; r jsonb;
begin
 insert into public.fontes(id,tipo,titulo,documento,mercado) values(f,'catalogo_montadora','Fonte sintética META 658','Documento sintético','BR');
 insert into public.montadoras(id,nome) values(ma,'Montadora CI 658 A'),(mb,'Montadora CI 658 B');
 insert into public.modelos(id,montadora_id,nome,categoria) values(mo,ma,'Modelo CI','passeio'),(mo2,mb,'Modelo CI','passeio');
 insert into public.geracoes(id,modelo_id,ordem,codigo_interno) values(g,mo,1,'G1'),(g2,mo2,1,'G1');
 insert into public.versoes(id,geracao_id,mercado,nome_comercial,regime_montagem,propulsao,regime_fonte_id) values
 (v,g,'BR','Versão CI','ckd','combustao',f),(v2,g2,'BR','Versão CI','importado_pronto','combustao',f);
 insert into public.familias_motor(id,nome,fabricante,desenvolvedor) values(fam,'Família CI 658','Fabricante independente CI','Desenvolvedor CI');
 insert into public.motores(id,familia_id,codigo,variante,cilindrada_cc,combustivel,fonte_id,status) values
 (m1,fam,'M-CI','1.0',999,'flex',f,'aprovado'),(m2,fam,'M-CI','1.6',1598,'flex',f,'aprovado'),(m3,fam,'M-CI','1.6 revisado',1598,'flex',f,'aprovado');
 insert into public.versao_motor(versao_id,motor_id,periodo_inicio,periodo_fim,fonte_id,status) values
 (v,m1,2014,2016,f,'aprovado'),(v,m2,2014,2016,f,'aprovado'),(v2,m1,2014,2016,f,'aprovado');
 insert into public.eventos_veiculo(id,versao_id,tipo,mercado,data_evento,precisao,fonte_id,status) values
 (ei,v,'inicio_comercializacao_br','BR','2014-01-01','ano',f,'aprovado'),
 (ef,v,'fim_comercializacao_br','BR','2016-01-01','ano',f,'aprovado'),
 (fi,v,'inicio_fabricacao','BR','2014-01-01','ano',f,'aprovado'),
 (ff,v,'fim_fabricacao','BR','2016-01-01','ano',f,'aprovado'),
 (e2i,v2,'inicio_importacao','BR','2014-01-01','ano',f,'aprovado'),
 (e2f,v2,'fim_importacao','BR','2016-01-01','ano',f,'aprovado');
 fato:=jsonb_build_object('montadora_id',ma,'modelo_id',mo,'geracao_id',g,'versao','Versão CI','motor_codigo','M-CI','motor_variante','1.0',
 'cilindrada_cc',999,'combustivel','flex','regime','ckd','tipo_ano','comercializacao_brasil','ano_inicio',2014,'ano_fim',2016);
 r:=private.meta_contexto_veicular_br(v,m1,ei,ef,fato);
 if r->>'estado' is distinct from 'contexto_estrutural_a_confirmar' or r->>'homologada' is distinct from 'false'
 or r->>'vigencia_regime_comprovada' is distinct from 'false' or r->>'periodo_motor_tipo_ano_comprovado' is distinct from 'false' then raise exception 'Contexto positivo inesperado: %',r;end if;
 raise notice 'ok META BR: contexto CKD com versão e motor explícitos, sem homologação';
 if private.meta_contexto_veicular_br(v,m2,ei,ef,fato)->>'estado' is distinct from 'motor_nao_conferido' then raise exception 'Motor de outra cilindrada aceito';end if;
 if private.meta_contexto_veicular_br(v,m2,ei,ef,fato||'{"motor_variante":"1.6","cilindrada_cc":1598}')->>'estado' is distinct from 'contexto_estrutural_a_confirmar' then raise exception 'Outra motorização legítima recusada';end if;
 if private.meta_contexto_veicular_br(v,m3,ei,ef,fato||'{"motor_variante":"1.6 revisado","cilindrada_cc":1598}')->>'estado' is distinct from 'vinculo_motor_nao_conferido' then raise exception 'Motor não vinculado aceito';end if;
 raise notice 'ok META BR: cilindrada não identifica revisão e mesmo modelo comporta motores distintos';
 outro:=fato||jsonb_build_object('montadora_id',mb,'modelo_id',mo2,'geracao_id',g2,'regime','importado','tipo_ano','importacao_brasil');
 if private.meta_contexto_veicular_br(v2,m1,e2i,e2f,outro)->>'estado' is distinct from 'contexto_estrutural_a_confirmar' then raise exception 'Motor compartilhado com vínculo explícito recusado';end if;
 if private.meta_contexto_veicular_br(v2,m2,e2i,e2f,outro||'{"motor_variante":"1.6","cilindrada_cc":1598}')->>'estado' is distinct from 'vinculo_motor_nao_conferido' then raise exception 'Motor transferido por família';end if;
 if private.meta_contexto_veicular_br(v2,m1,e2i,e2f,fato)->>'estado' is distinct from 'versao_ou_regime_nao_conferido' then raise exception 'Identidade de montadora transferida';end if;
 raise notice 'ok META BR: compartilhamento de motor exige vínculo direto por versão';
 if private.meta_contexto_veicular_br(v,m1,ei,ef,fato||'{"regime":"skd"}')->>'estado' is distinct from 'versao_ou_regime_nao_conferido' then raise exception 'Regime divergente aceito';end if;
 if private.meta_contexto_veicular_br(v,m1,fi,ff,fato)->>'estado' is distinct from 'inicio_nao_conferido' then raise exception 'Fabricação confundida com venda';end if;
 if private.meta_contexto_veicular_br(v,m1,fi,ff,fato||'{"tipo_ano":"fabricacao"}')->>'estado' is distinct from 'contexto_estrutural_a_confirmar' then raise exception 'Cronologia de fabricação recusada';end if;
 if private.meta_contexto_veicular_br(v,m1,ei,ef,fato||'{"tipo_ano":"ano_modelo_crlv"}')->>'estado' is distinct from 'tipo_ano_sem_prova_especifica' then raise exception 'Ano modelo inferido';end if;
 if private.meta_contexto_veicular_br(v,m1,ei,ef,fato||'{"ano_fim":2017}')->>'estado' is distinct from 'vinculo_motor_nao_conferido' then raise exception 'Período estendido';end if;
 raise notice 'ok META BR: CKD/SKD/importação e tipos de ano não são intercambiáveis';
 if has_function_privilege('anon','private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb)','execute')
 or has_function_privilege('authenticated','private.meta_contexto_veicular_br(uuid,uuid,uuid,uuid,jsonb)','execute') then raise exception 'Função exposta';end if;
 if exists(select 1 from public.pecas_aplicacoes_tecnicas where versao_id in(v,v2)) then raise exception 'Aplicação de peça inferida';end if;
 raise notice 'ok META BR: sem inferência de aplicação ou autorização pública';
end $teste$;
rollback;
