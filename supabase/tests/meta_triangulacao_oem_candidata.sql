\set ON_ERROR_STOP on
do $$begin if current_database() not in ('conecta_teste','ci_tudo') then raise exception 'Banco descartável obrigatório';end if;end$$;
begin;
-- META P1: funções EFETIVAS no schema por 20261206100000_meta_p1_inteligencia_automotiva_efetiva.sql.
do $efetiva$
declare f text;
begin
 foreach f in array array[
  'private.meta_dossie_triangular_oem(uuid,uuid,jsonb)',
  'private.meta_referencia_direta_dossie(uuid,uuid,uuid,uuid,jsonb)'
 ] loop
  if to_regprocedure(f) is null then
   raise exception 'FALHOU: % não está efetiva no schema (migration P1 ausente)', f;
  end if;
  if has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') then
   raise exception 'FALHOU: % exposta a anon/authenticated', f;
  end if;
 end loop;
end$efetiva$;
do $teste$
declare
 a uuid:='fa656000-0000-0000-0000-000000000001'; b uuid:='fa656000-0000-0000-0000-000000000002'; c uuid:='fa656000-0000-0000-0000-000000000003';
 m uuid:='fa656000-0000-0000-0000-000000000004'; f uuid:='fa656000-0000-0000-0000-000000000005';
 ev jsonb; r jsonb; estrangeiro jsonb; duplicado jsonb; incorreto jsonb; conflito jsonb; licenca jsonb;
begin
 insert into public.montadoras(id,nome) values(m,'Montadora sintética META 656');
 insert into public.fabricantes_peca(id,nome) values(f,'Fabricante sintético META 656');
 insert into public.pecas_ref(id,classe,montadora_id,fabricante_id,codigo) values
 (a,'genuina',m,null,'CI-OE-656'),(b,'aftermarket_equivalente',null,f,'CI-AM-656'),(c,'aftermarket_equivalente',null,f,'CI-OUTRO-656');
 insert into public.fontes(id,tipo,titulo,documento,mercado,licenciada) values
 ('fa656000-0000-0000-0000-000000000011','epc','EPC sintético','EPC CI p.1','BR',false),
 ('fa656000-0000-0000-0000-000000000012','doc_fabricante_componente','Catálogo sintético','FAB CI p.2','BR',false),
 ('fa656000-0000-0000-0000-000000000013','catalogo_comercial','B2B sintético','B2B CI p.3','BR',false),
 ('fa656000-0000-0000-0000-000000000014','catalogo_comercial','B2C sintético','B2C CI p.4','BR',false),
 ('fa656000-0000-0000-0000-000000000015','catalogo_comercial','B2C exterior','B2C US p.5','US',false),
 ('fa656000-0000-0000-0000-000000000016','base_licenciada','Base sem licença','BASE CI p.6','BR',false);
 select jsonb_agg(jsonb_build_object('origem_peca_id',a,'destino_peca_id',b,'fonte_id',x.id,'localizador',x.documento,
 'origem_documental',v.raiz,'canal',v.canal,'sentido','corrobora','observacao','Declaração sintética de referência direta') order by v.ord)
 into ev from (values
 (1,'fa656000-0000-0000-0000-000000000011'::uuid,'epc_oem','montadora-ci'),
 (2,'fa656000-0000-0000-0000-000000000012'::uuid,'fabricante','fabricante-ci'),
 (3,'fa656000-0000-0000-0000-000000000013'::uuid,'b2b','distribuidor-ci'),
 (4,'fa656000-0000-0000-0000-000000000014'::uuid,'b2c','varejo-ci')) v(ord,id,canal,raiz)
 join public.fontes x on x.id=v.id;
 r:=private.meta_dossie_triangular_oem(a,b,ev);
 if r->>'estado' is distinct from 'triangulo_estruturado_a_confirmar' or r->>'aprovacao_automatica' is distinct from 'false' or r->>'independencia_verificada' is distinct from 'false' then raise exception 'Triângulo inesperado: %',r;end if;
 raise notice 'ok META triangulação: dossiê completo não aprova nem prova independência';
 r:=private.meta_dossie_triangular_oem(a,b,jsonb_build_array(ev->0,ev->1));
 if r->>'estado' is distinct from 'base_tecnica_a_confirmar' then raise exception 'Base técnica inesperada: %',r;end if;
 raise notice 'ok META triangulação: fonte comercial não é obrigatória para revisão técnica';
 r:=private.meta_dossie_triangular_oem(a,b,jsonb_build_array(ev->2,ev->3));
 if r->>'estado' is distinct from 'indicio_a_confirmar' then raise exception 'Comercial virou prova: %',r;end if;
 raise notice 'ok META triangulação: B2B/B2C isolados são indícios';
 duplicado:=jsonb_set(ev,'{3,origem_documental}',to_jsonb('fabricante-ci'::text));
 r:=private.meta_dossie_triangular_oem(a,b,duplicado);
 if r->>'triangulo_estruturado' is distinct from 'false' then raise exception 'Espelho contado como independente';end if;
 raise notice 'ok META triangulação: republicação da mesma raiz não completa triângulo';
 estrangeiro:=jsonb_set(ev,'{3}',(ev->3)||jsonb_build_object('fonte_id','fa656000-0000-0000-0000-000000000015','localizador','B2C US p.5'));
 r:=private.meta_dossie_triangular_oem(a,b,estrangeiro);
 if r->>'complementares' is distinct from '1' or r->>'triangulo_estruturado' is distinct from 'false' then raise exception 'Mercado estrangeiro contaminou BR';end if;
 raise notice 'ok META triangulação: fonte US separada de BR';
 incorreto:=jsonb_set(ev,'{3,destino_peca_id}',to_jsonb(c));
 r:=private.meta_dossie_triangular_oem(a,b,incorreto);
 if r->>'recusadas' is distinct from '1' or r->>'estado' is distinct from 'dossie_incompleto' then raise exception 'Aresta indireta aceita';end if;
 raise notice 'ok META triangulação: A-B e B-C não comprovam A-C';
 conflito:=ev||jsonb_build_array((ev->1)||'{"sentido":"contradiz"}'::jsonb);
 r:=private.meta_dossie_triangular_oem(a,b,conflito);
 if r->>'estado' is distinct from 'conflito_revisao' then raise exception 'Divergência ignorada';end if;
 raise notice 'ok META triangulação: conflito impede conclusão';
 r:=private.meta_dossie_triangular_oem(a,b,jsonb_set(ev,'{2,canal}',to_jsonb('fabricante'::text)));
 if r->>'recusadas' is distinct from '1' then raise exception 'Fonte comercial promovida a técnica';end if;
 raise notice 'ok META triangulação: autoridade vem do cadastro de fontes';
 licenca:=ev||jsonb_build_array((ev->3)||jsonb_build_object('canal','base_licenciada','fonte_id','fa656000-0000-0000-0000-000000000016','localizador','BASE CI p.6'));
 r:=private.meta_dossie_triangular_oem(a,b,licenca);
 if r->>'recusadas' is distinct from '1' then raise exception 'Base sem licença aceita';end if;
 raise notice 'ok META triangulação: base licenciada sem licença recusada';
 r:=private.meta_dossie_triangular_oem(a,b,jsonb_set(ev,'{1,localizador}',to_jsonb('localizador não registrado'::text)));
 if r->>'recusadas' is distinct from '1' then raise exception 'Localizador incorreto aceito';end if;
 raise notice 'ok META triangulação: localizador deve corresponder ao registro';
 if exists(select 1 from public.ref_cruzada where origem_peca_id=a or destino_peca_id=b) then raise exception 'Grafo alterado';end if;
 if has_function_privilege('anon','private.meta_dossie_triangular_oem(uuid,uuid,jsonb)','execute') or has_function_privilege('authenticated','private.meta_dossie_triangular_oem(uuid,uuid,jsonb)','execute') then raise exception 'Função exposta';end if;
 raise notice 'ok META triangulação: grafo não gravado e acesso direto negado';
 -- Dossiê agora precisa corresponder a uma aresta realmente registrada e
 -- ao fabricante exato, sem transferir aplicação nem homologar equivalência.
 update public.pecas_ref set fonte_id='fa656000-0000-0000-0000-000000000011' where id=a;
 update public.pecas_ref set fonte_id='fa656000-0000-0000-0000-000000000012' where id in (b,c);
 insert into public.ref_cruzada(id,origem_peca_id,destino_peca_id,tipo,mercado,fonte_id) values
 ('fa656000-0000-0000-0000-000000000021',a,b,'referencia_cruzada','BR','fa656000-0000-0000-0000-000000000012'),
 ('fa656000-0000-0000-0000-000000000022',b,c,'referencia_cruzada','BR','fa656000-0000-0000-0000-000000000012');
 r:=private.meta_referencia_direta_dossie('fa656000-0000-0000-0000-000000000021',a,b,f,ev);
 if r->>'estado' is distinct from 'referencia_direta_a_confirmar' or r->>'fabricante_id' is distinct from f::text
 or r->>'equivalencia_comprovada' is distinct from 'false' or r->>'aplicacao_transferida' is distinct from 'false'
 or r->>'aprovacao_automatica' is distinct from 'false' then raise exception 'Vínculo direto inesperado: %',r;end if;
 if private.meta_referencia_direta_dossie('fa656000-0000-0000-0000-000000000021',a,b,m,ev)->>'estado' is distinct from 'fabricante_ou_peca_nao_conferido' then raise exception 'Fabricante alheio aceito';end if;
 if private.meta_referencia_direta_dossie('fa656000-0000-0000-0000-000000000022',a,c,f,ev)->>'estado' is distinct from 'aresta_direta_nao_conferida' then raise exception 'Transitividade aceita';end if;
 if private.meta_referencia_direta_dossie('fa656000-0000-0000-0000-000000000021',a,b,f,conflito)->>'estado' is distinct from 'evidencia_da_aresta_incompleta' then raise exception 'Conflito aceito';end if;
 update public.ref_cruzada set fonte_id='fa656000-0000-0000-0000-000000000013' where id='fa656000-0000-0000-0000-000000000021';
 if private.meta_referencia_direta_dossie('fa656000-0000-0000-0000-000000000021',a,b,f,ev)->>'estado' is distinct from 'evidencia_da_aresta_incompleta' then raise exception 'Fonte comercial virou prova da aresta';end if;
 if (select count(*) from public.ref_cruzada where origem_peca_id in (a,b) and status='a_confirmar')<>2 then raise exception 'Arestas alteradas pela conferência';end if;
 if has_function_privilege('anon','private.meta_referencia_direta_dossie(uuid,uuid,uuid,uuid,jsonb)','execute') or has_function_privilege('authenticated','private.meta_referencia_direta_dossie(uuid,uuid,uuid,uuid,jsonb)','execute') then raise exception 'Função exposta';end if;
 raise notice 'ok META referência direta: aresta real, fabricante exato, fonte técnica, sem transitividade ou homologação';

end $teste$;
rollback;
