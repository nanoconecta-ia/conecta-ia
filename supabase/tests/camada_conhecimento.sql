-- Testa a camada de conhecimento (atores, regime BR, bula técnica, intercâmbio, filtros da vitrine) com dados FICTÍCIOS; desfaz tudo no fim.
begin;
create or replace function public.afirma(ok boolean, msg text) returns void language plpgsql as
$$ begin if ok is distinct from true then raise exception 'FALHOU: %', msg; end if; raise notice 'ok: %', msg; end $$;
insert into public.fontes (id, tipo, titulo, url) values ('f0000000-0000-0000-0000-0000000000f4', 'outra', 'Fonte CK', 'https://exemplo.invalid/ck');

-- (1) papéis: classificar exige fonte; fabricante de motor não é montadora
insert into public.fabricantes_peca (id, nome) values ('b1000000-0000-0000-0000-0000000000a1', 'FabMotorTeste'), ('b1000000-0000-0000-0000-0000000000a2', 'FabPecaTeste'), ('b1000000-0000-0000-0000-0000000000a3', 'FabPecaTeste2');
do $$ begin
  begin update public.fabricantes_peca set papel = 'fabricante_motor' where nome = 'FabMotorTeste'; raise exception 'deveria recusar'; exception when check_violation then null; end;
end $$;
update public.fabricantes_peca set papel = 'fabricante_motor', segmentos = array['pesado', 'agricola', 'linha_amarela'], papel_fonte_id = 'f0000000-0000-0000-0000-0000000000f4' where nome = 'FabMotorTeste';
update public.fabricantes_peca set papel = 'sistemista_autopeca', segmentos = array['leve'], papel_fonte_id = 'f0000000-0000-0000-0000-0000000000f4' where nome in ('FabPecaTeste', 'FabPecaTeste2');
select public.afirma((select papel from public.fabricantes_peca where nome = 'FabMotorTeste') = 'fabricante_motor', 'fabricante de motor classificado com fonte');
do $$ begin
  begin update public.fabricantes_peca set segmentos = array['espacial'] where nome = 'FabPecaTeste'; raise exception 'deveria recusar'; exception when check_violation then null; end;
end $$;
select public.afirma(true, 'segmento fora da lista é recusado');

-- (2) regime de montagem BR exige fonte
insert into public.montadoras (id, nome) values ('b0000000-0000-0000-0000-0000000000a1', 'MarcaCK');
insert into public.modelos (id, montadora_id, nome, categoria) values ('b2000000-0000-0000-0000-0000000000a1', 'b0000000-0000-0000-0000-0000000000a1', 'UtilCK', 'utilitario');
insert into public.geracoes (id, modelo_id, ordem) values ('b3000000-0000-0000-0000-0000000000a1', 'b2000000-0000-0000-0000-0000000000a1', 1);
insert into public.versoes (id, geracao_id, mercado, nome_comercial) values ('b4000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-0000000000a1', 'BR', 'CK BR');
do $$ begin
  begin update public.versoes set regime_montagem = 'ckd' where id = 'b4000000-0000-0000-0000-0000000000a1'; raise exception 'deveria recusar'; exception when check_violation then null; end;
end $$;
select public.afirma(true, 'regime de montagem sem fonte é recusado');
update public.versoes set regime_montagem = 'ckd', propulsao = 'combustao', regime_fonte_id = 'f0000000-0000-0000-0000-0000000000f4' where id = 'b4000000-0000-0000-0000-0000000000a1';

-- (3) bula técnica
insert into public.sistemas_mecanicos (id, nivel, nome, icone, origem, status) values ('b5000000-0000-0000-0000-0000000000a1', 1, 'Motor CK', 'motor', 'teste', 'aprovada');
insert into public.taxonomia_nos (id, perfil_ramo, nome, slug, sistema_id) values ('b6000000-0000-0000-0000-0000000000a1', 'autopecas', 'Junta CK', 'junta-ck', 'b5000000-0000-0000-0000-0000000000a1');
insert into public.lojas (id, nome, slug) values ('c9000000-0000-0000-0000-0000000000c1', 'Loja CK', 'ck-a'), ('c9000000-0000-0000-0000-0000000000c2', 'Outra CK', 'ck-b');
insert into public.produtos (id, loja_id, bling_id, sku, nome, preco, estoque, publicado, taxonomia_no_id) values
  ('c8000000-0000-0000-0000-0000000000a1', 'c9000000-0000-0000-0000-0000000000c1', 'k1', 'CK-1', 'Junta publicada', 100, 5, true, 'b6000000-0000-0000-0000-0000000000a1'),
  ('c8000000-0000-0000-0000-0000000000a2', 'c9000000-0000-0000-0000-0000000000c1', 'k2', 'CK-2', 'Junta sem estoque', 100, 0, true, 'b6000000-0000-0000-0000-0000000000a1');
insert into public.pecas_ref (id, classe, fabricante_id, codigo, taxonomia_no_id, fonte_id, verificado_em, status) values
  ('b7000000-0000-0000-0000-0000000000a1', 'aftermarket_equivalente', 'b1000000-0000-0000-0000-0000000000a2', 'JG-100', 'b6000000-0000-0000-0000-0000000000a1', 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado'),
  ('b7000000-0000-0000-0000-0000000000a2', 'aftermarket_equivalente', 'b1000000-0000-0000-0000-0000000000a3', 'JG-200', 'b6000000-0000-0000-0000-0000000000a1', 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado');
insert into public.produto_pecas_ref (loja_id, produto_id, peca_id, relacao, fonte_id, verificado_em, status) values
  ('c9000000-0000-0000-0000-0000000000c1', 'c8000000-0000-0000-0000-0000000000a1', 'b7000000-0000-0000-0000-0000000000a1', 'e_esta_peca', 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado'),
  ('c9000000-0000-0000-0000-0000000000c1', 'c8000000-0000-0000-0000-0000000000a2', 'b7000000-0000-0000-0000-0000000000a2', 'e_esta_peca', 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado');
insert into public.especificacoes_exigidas (taxonomia_no_id, nome, unidade, origem, status) values
  ('b6000000-0000-0000-0000-0000000000a1', 'espessura', 'mm', 'teste', 'aprovada'), ('b6000000-0000-0000-0000-0000000000a1', 'diametro', 'mm', 'teste', 'proposta');
select public.afirma((public.bula_tecnica_do_sku('c9000000-0000-0000-0000-0000000000c1', 'CK-1')->>'bula_completa')::boolean = false, 'sem a medida exigida aprovada a bula NÃO está completa');
select public.afirma(public.bula_tecnica_do_sku('c9000000-0000-0000-0000-0000000000c1', 'CK-1')->'pecas'->0->'medidas_faltando'->0->>'nome' = 'espessura', 'a medida faltante é apontada; exigência só proposta não conta');
do $$ begin
  begin insert into public.peca_especificacoes (peca_id, nome, unidade, status) values ('b7000000-0000-0000-0000-0000000000a1', 'espessura', 'mm', 'aprovado'); raise exception 'deveria recusar'; exception when check_violation then null; end;
end $$;
select public.afirma(true, 'medida aprovada sem fonte/valor é recusada');
insert into public.peca_especificacoes (peca_id, nome, valor_num, unidade, fonte_id, verificado_em, status) values ('b7000000-0000-0000-0000-0000000000a1', 'espessura', 1.20, 'mm', 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado');
select public.afirma((public.bula_tecnica_do_sku('c9000000-0000-0000-0000-0000000000c1', 'CK-1')->>'bula_completa')::boolean, 'com a medida exigida aprovada a bula fica completa');
insert into public.peca_contraindicacoes (peca_id, tipo, texto, fonte_id, verificado_em, status) values
  ('b7000000-0000-0000-0000-0000000000a1', 'montagem', 'Não reutilizar parafusos do cabeçote', 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado'),
  ('b7000000-0000-0000-0000-0000000000a1', 'uso', 'rascunho ainda sem fonte', null, null, 'a_confirmar');
select public.afirma(jsonb_array_length(public.bula_tecnica_do_sku('c9000000-0000-0000-0000-0000000000c1', 'CK-1')->'pecas'->0->'contraindicacoes') = 1, 'só contraindicação aprovada aparece');
select public.afirma(public.bula_tecnica_do_sku('c9000000-0000-0000-0000-0000000000c2', 'CK-1') ? 'erro', 'outra loja não enxerga o SKU (isolamento)');

-- (4) intercâmbio entre fabricantes: relação direta, sem transitividade
insert into public.ref_cruzada (origem_peca_id, destino_peca_id, tipo, fonte_id, verificado_em, status) values
  ('b7000000-0000-0000-0000-0000000000a1', 'b7000000-0000-0000-0000-0000000000a2', 'referencia_cruzada', 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado');
select public.afirma(public.intercambio_da_peca('JG-100')->'equivalentes'->0->>'fabricante' = 'FabPecaTeste2', 'a peça aparece fabricada pela outra marca');
select public.afirma(public.intercambio_da_peca('jg 100')->'equivalentes'->0->>'relacao' = 'referencia_cruzada', 'o tipo de relação é informado (referência não é equivalência)');
select public.afirma(jsonb_array_length(public.intercambio_da_peca('JG-200')->'equivalentes') = 0, 'sem transitividade nem inversão automática');
select public.afirma(public.intercambio_da_peca('x') ? 'erro', 'código curto é recusado');

-- (5) filtros da vitrine e bloco de aplicações
insert into public.pecas_aplicacoes_tecnicas (peca_id, versao_id, periodo_inicio, fonte_id, verificado_em, status) values
  ('b7000000-0000-0000-0000-0000000000a1', 'b4000000-0000-0000-0000-0000000000a1', 2014, 'f0000000-0000-0000-0000-0000000000f4', now(), 'aprovado');
select public.afirma(public.filtros_da_vitrine('c9000000-0000-0000-0000-0000000000c1')->'categorias'->0->>'icone' = 'motor', 'categoria sai com o ícone da árvore funcional');
select public.afirma((public.filtros_da_vitrine('c9000000-0000-0000-0000-0000000000c1')->'categorias'->0->>'total')::int = 1, 'conta só publicado com estoque');
select public.afirma(public.filtros_da_vitrine('c9000000-0000-0000-0000-0000000000c1')->'montadoras'->0->>'nome' = 'MarcaCK', 'montadora vem da aplicação aprovada');
select public.afirma(public.filtros_da_vitrine('c9000000-0000-0000-0000-0000000000c1')->'fabricantes'->0->>'nome' = 'FabPecaTeste', 'fabricante vem da peça aprovada');
select public.afirma(jsonb_array_length(public.filtros_da_vitrine('c9000000-0000-0000-0000-0000000000c2')->'categorias') = 0, 'outra loja não vê os filtros da primeira');
select public.afirma(public.aplicacoes_publicas_do_produto('c9000000-0000-0000-0000-0000000000c1', 'CK-1')->'aplicacoes'->0->>'regime_montagem' = 'ckd', 'bloco de aplicações traz o regime de montagem BR');
select public.afirma(jsonb_array_length(public.aplicacoes_publicas_do_produto('c9000000-0000-0000-0000-0000000000c1', 'CK-2')->'aplicacoes') = 0, 'sem aplicação aprovada, sem bloco (não confirmado)');

-- META Fase 3: reutiliza a fixture da camada de conhecimento e verifica a matriz por UUID.
insert into public.versoes (id, geracao_id, mercado, nome_comercial) values
 ('b4000000-0000-0000-0000-0000000000a2','b3000000-0000-0000-0000-0000000000a1','EU','CK EU');
insert into public.pecas_aplicacoes_tecnicas (peca_id,versao_id,mercado,periodo_inicio,fonte_id,verificado_em,status) values
 ('b7000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a2','EU',2015,'f0000000-0000-0000-0000-0000000000f4',now(),'aprovado'),
 ('b7000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a2','BR',2016,'f0000000-0000-0000-0000-0000000000f4',now(),'aprovado'),
 ('b7000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a1','BR',2017,null,null,'a_confirmar'),
 ('b7000000-0000-0000-0000-0000000000a2','b4000000-0000-0000-0000-0000000000a1','BR',2018,'f0000000-0000-0000-0000-0000000000f4',now(),'aprovado');
do $meta_teste$
declare l uuid:='c9000000-0000-0000-0000-0000000000c1'; outra uuid:='c9000000-0000-0000-0000-0000000000c2'; p uuid:='c8000000-0000-0000-0000-0000000000a1'; d jsonb; r text;
begin
 d:=public.meta_matriz_aplicacoes(l,p);
 perform public.afirma(jsonb_array_length(d->'brasil')=1,'META: BR direta aprovada, sem herdar aplicação de equivalente');
 perform public.afirma(jsonb_array_length(d->'internacional')=1,'META: aplicação EU separada');
 perform public.afirma(jsonb_array_length(d->'revisao')=2,'META: divergência de mercado e candidata não homologadas');
 perform public.afirma(d->'brasil'->0->>'ano_inicio_catalogo'='2014' and d->'brasil'->0->>'ano_fim_catalogo' is null,'META: período de catálogo não inventa ano final');
 perform public.afirma((d->>'escrita_liberada')::boolean=false and (d->>'publicacao_liberada')::boolean=false,'META: matriz não autoriza operação');
 d:=public.meta_matriz_aplicacoes(outra,p);
 perform public.afirma((d->>'encontrado')::boolean=false and jsonb_array_length(d->'brasil')=0 and jsonb_array_length(d->'revisao')=0,'META: produto de outra loja não localizado');
 foreach r in array array['anon','authenticated'] loop
   perform public.afirma(not has_function_privilege(r,'public.meta_matriz_aplicacoes(uuid,uuid)','EXECUTE'),'META: matriz privada '||r);
 end loop;
end $meta_teste$;


-- META Fase 4: código coincidente de outro fabricante não é identidade;
-- A -> B -> C não implica A -> C e B -> A não equivale a A -> B.
insert into public.pecas_ref(id,classe,fabricante_id,codigo,taxonomia_no_id,fonte_id,verificado_em,status) values
 ('b7000000-0000-0000-0000-0000000000a3','aftermarket_equivalente','b1000000-0000-0000-0000-0000000000a3','JG-100','b6000000-0000-0000-0000-0000000000a1','f0000000-0000-0000-0000-0000000000f4',now(),'aprovado'),
 ('b7000000-0000-0000-0000-0000000000a4','aftermarket_equivalente','b1000000-0000-0000-0000-0000000000a3','JG-PENDENTE','b6000000-0000-0000-0000-0000000000a1',null,null,'a_confirmar');
insert into public.ref_cruzada (origem_peca_id,destino_peca_id,tipo,mercado,fonte_id,verificado_em,status,evidencia_validacao) values
 ('b7000000-0000-0000-0000-0000000000a2','b7000000-0000-0000-0000-0000000000a3','referencia_cruzada','BR','f0000000-0000-0000-0000-0000000000f4',now(),'aprovado',null),
 ('b7000000-0000-0000-0000-0000000000a2','b7000000-0000-0000-0000-0000000000a1','substituicao_engenharia','BR','f0000000-0000-0000-0000-0000000000f4',now(),'aprovado','Fixture: substituição somente na direção declarada'),
 ('b7000000-0000-0000-0000-0000000000a1','b7000000-0000-0000-0000-0000000000a4','referencia_cruzada','BR',null,null,'a_confirmar',null);
insert into public.evidencias(fonte_id,tipo_relacionamento,relacionamento_id,campo,status,verificado_em)
 select fonte_id,'intercambio',id,'codigo','confirmada',now()
 from public.ref_cruzada where origem_peca_id='b7000000-0000-0000-0000-0000000000a1' and destino_peca_id='b7000000-0000-0000-0000-0000000000a2';
insert into public.evidencias(fonte_id,tipo_relacionamento,relacionamento_id,campo,status,verificado_em)
 select fonte_id,'intercambio',id,'medidas','confirmada',now()
 from public.ref_cruzada where origem_peca_id='b7000000-0000-0000-0000-0000000000a1' and destino_peca_id='b7000000-0000-0000-0000-0000000000a2';
do $meta_inter_teste$
declare l uuid:='c9000000-0000-0000-0000-0000000000c1'; outra uuid:='c9000000-0000-0000-0000-0000000000c2'; p uuid:='c8000000-0000-0000-0000-0000000000a1'; d jsonb; r text;
begin
 d:=public.meta_matriz_intercambio(l,p);
 perform public.afirma(jsonb_array_length(d->'referencias_documentadas')=1,'META: referência direta sem trânsito nem confusão de códigos');
 perform public.afirma(d->'referencias_documentadas'->0->>'tipo'='referencia_cruzada','META: referência documental não é equivalência');
 perform public.afirma(jsonb_array_length(d->'relacoes_tecnicas_registradas')=1 and d->'relacoes_tecnicas_registradas'->0->>'sentido_relativo'='entrada' and d->'relacoes_tecnicas_registradas'->0->'origem'->>'codigo'='JG-200','META: substituição direcional não invertida');
 perform public.afirma(jsonb_array_length(d->'revisao')=1,'META: relação pendente em revisão');
 perform public.afirma(jsonb_array_length(d->'referencias_documentadas'->0->'evidencias')=2 and (d->'referencias_documentadas'->0->>'fontes_distintas_confirmadas')::int=1,'META: duas evidências da mesma fonte não contam duas fontes');
 perform public.afirma(jsonb_array_length(d->'referencias_documentadas'->0->'medidas_origem')=1 and jsonb_array_length(d->'referencias_documentadas'->0->'medidas_destino')=0,'META: medidas de cada peça independentes');
 perform public.afirma((d->'referencias_documentadas'->0->>'compatibilidade_veicular_inferida')::boolean=false and (d->>'escrita_liberada')::boolean=false and (d->>'publicacao_liberada')::boolean=false,'META: nenhuma autorização ou aplicação inferida');
 d:=public.meta_matriz_intercambio(outra,p);
 perform public.afirma((d->>'encontrado')::boolean=false and jsonb_array_length(d->'referencias_documentadas')=0 and jsonb_array_length(d->'relacoes_tecnicas_registradas')=0 and jsonb_array_length(d->'revisao')=0,'META: intercâmbio de outra loja não localizado');
 foreach r in array array['anon','authenticated'] loop
  perform public.afirma(not has_function_privilege(r,'public.meta_matriz_intercambio(uuid,uuid)','EXECUTE'),'META: intercâmbio privado '||r);
 end loop;
end $meta_inter_teste$;


-- META Fase 5: fixtures artificiais, não reproduzem catálogos reais.
insert into public.pecas_ref(id,classe,montadora_id,codigo,fonte_id,verificado_em,status) values
 ('b7000000-0000-0000-0000-0000000000a5','genuina','b0000000-0000-0000-0000-0000000000a1','OEM-CK-FICTICIO','f0000000-0000-0000-0000-0000000000f4',now(),'aprovado');
do $meta_epc_teste$
declare l uuid:='c9000000-0000-0000-0000-0000000000c1'; p uuid:='c8000000-0000-0000-0000-0000000000a1';
 outra uuid:='c9000000-0000-0000-0000-0000000000c2';
 v uuid:='b4000000-0000-0000-0000-0000000000a1'; f uuid:='f0000000-0000-0000-0000-0000000000f4';
 o uuid:='b7000000-0000-0000-0000-0000000000a5'; ap uuid; pa uuid; pb uuid; n uuid; n2 uuid; e uuid; e2 uuid; d jsonb; r text;
begin
 select id into strict ap from public.pecas_aplicacoes_tecnicas where peca_id='b7000000-0000-0000-0000-0000000000a1' and versao_id=v and periodo_inicio=2014;
 insert into public.pranchas_epc(titulo,versao_id,catalogo_codigo,prancha_codigo,mercado,fonte_id,status,imagem_url,imagem_licenciada,licenca_fonte_id,licenca_revisada_em,imagem_sha256,largura_px,altura_px)
 values('Prancha sintética',v,'TESTE','01','BR',f,'aprovado','https://example.invalid/privado?session=teste',true,f,now(),repeat('a',64),1000,800) returning id into pa;
 insert into public.pranchas_epc(titulo,versao_id,catalogo_codigo,prancha_codigo,mercado,fonte_id,status)
 values('Metadados sem licença',v,'TESTE','02','BR',f,'aprovado') returning id into pb;
 n:=gen_random_uuid(); n2:=gen_random_uuid();
 insert into public.evidencias(fonte_id,tipo_relacionamento,relacionamento_id,status,verificado_em) values(f,'prancha_pnc',n,'confirmada',now()) returning id into e;
 insert into public.evidencias(fonte_id,tipo_relacionamento,relacionamento_id,status,verificado_em) values(f,'prancha_pnc',n2,'confirmada',now()) returning id into e2;
 insert into public.nos_pnc(id,prancha_id,codigo_pnc,oem_peca_id,aplicacao_id,status,evidencia_id,fonte_id,coord_x,coord_y,poligono) values
 (n,pa,'26300',o,ap,'aprovado',e,f,0.2,0.3,'[{"x":0.1,"y":0.1},{"x":0.3,"y":0.1},{"x":0.2,"y":0.4}]'),
 (n2,pb,'26300',o,ap,'aprovado',e2,f,0.2,0.3,null);
 d:=public.meta_matriz_epc(l,p);
 perform public.afirma(jsonb_array_length(d->'nos')=2,'META EPC: PNC repetido em pranchas diferentes');
 perform public.afirma(exists(select 1 from jsonb_array_elements(d->'nos') j where j->>'no_id'=n::text and j->>'oem'='OEM-CK-FICTICIO' and (j->>'x')::numeric=0.2 and jsonb_array_length(j->'poligono')=3),'META EPC: geometria licenciada e OEM contextual');
 perform public.afirma(exists(select 1 from jsonb_array_elements(d->'nos') j where j->>'no_id'=n2::text and j->>'x' is null and j->>'poligono' is null),'META EPC: sem licença não retorna geometria');
 perform public.afirma(position('session=teste' in d::text)=0 and (d->>'midia_liberada')::boolean=false and (d->>'publicacao_liberada')::boolean=false,'META EPC: sem URL privada ou publicação');
 update public.nos_pnc set evidencia_id=e2 where id=n;
 d:=public.meta_matriz_epc(l,p);
 perform public.afirma(exists(select 1 from jsonb_array_elements(d->'nos') j where j->>'no_id'=n::text and j->>'oem' is null and j->>'x' is null),'META EPC: evidência de outro nó não valida vínculo');
 d:=public.meta_matriz_epc(outra,p);
 perform public.afirma((d->>'encontrado')::boolean=false and jsonb_array_length(d->'nos')=0,'META EPC: isolamento loja');
 perform public.afirma(not private.meta_poligono_normalizado('[{"x":0,"y":0},{"x":1.2,"y":0},{"x":0,"y":1}]'),'META EPC: fora da escala recusado');
 perform public.afirma(not private.meta_poligono_normalizado('[{"x":0,"y":0},{"x":0,"y":0},{"x":0,"y":1}]'),'META EPC: vértice repetido recusado');
 perform public.afirma(not private.meta_poligono_normalizado('[{"x":"0","y":0},{"x":1,"y":0},{"x":0,"y":1}]'),'META EPC: string em coordenada recusada');
 perform public.afirma(not private.meta_poligono_normalizado('[{"x":0,"y":0},{"x":0.5,"y":0.5},{"x":1,"y":1}]'),'META EPC: área nula recusada');
 foreach r in array array['anon','authenticated'] loop
  perform public.afirma(not has_function_privilege(r,'public.meta_matriz_epc(uuid,uuid)','EXECUTE'),'META EPC: consulta privada '||r);
 end loop;
end $meta_epc_teste$;


-- META Fase 8: paletas sintéticas por loja e identidade; não cria perfis reais.
do $meta_perf_teste$
declare l uuid:='c9000000-0000-0000-0000-0000000000c1'; outra uuid:='c9000000-0000-0000-0000-0000000000c2';
 p uuid:='c8000000-0000-0000-0000-0000000000a1'; u uuid:='b8000000-0000-0000-0000-0000000000a8';
 fab uuid:='b1000000-0000-0000-0000-0000000000a2'; mont uuid:='b0000000-0000-0000-0000-0000000000a1';
 mod uuid:='b2000000-0000-0000-0000-0000000000a1';
 tokens jsonb:='{"accent":"#164d80","deep":"#112e4e","soft":"#eaf1f8","extra":"privado"}'; d jsonb; r text;
begin
 -- A fixture anterior não preenchia a situação comercial; o portão exige A.
 update public.produtos set situacao='A' where id=p and loja_id=l;
 update public.lojas set ativa=true where id=l;
 insert into public.usuarios_loja(loja_id,user_id,papel) values(l,u,'lojista');
 insert into public.perfis_visuais(loja_id,escopo_tipo,escopo_id,nome,tokens_cor,contraste_validado,aprovado,aprovado_por,aprovado_em,logotipo_url)
 values(l,'marca',fab,'Candidato sintético',tokens,true,true,u,now(),'https://example.invalid/privado'),
       (l,'montadora',mont,'Contexto sintético',tokens,true,true,u,now(),null),
       (outra,'marca',fab,'Outro tenant',tokens,true,true,u,now(),null);
 d:=public.meta_perfis_ficha(l,p);
 perform public.afirma(jsonb_array_length(d)=1 and d->0->>'nome'='FabPecaTeste','META PERFIL: fabricante direto aprovado, sem contexto de aplicação ainda privada');
 perform public.afirma(position('privado' in d::text)=0 and not(d->0 ? 'aprovado_por'),'META PERFIL: apenas nome canônico e três tokens');
 insert into public.marcas(id,loja_id,nome,tipo,status) values('b8000000-0000-0000-0000-0000000000a9',l,'Marca veicular fixture','veiculo','aprovado');
 insert into public.produto_aplicacoes(loja_id,produto_id,modelo,modelo_id,status,fonte,coletado_em,ano_inicial,codigo_oem,montadora_origem_id)
 values(l,p,'UtilCK',mod,'aprovado','Fixture sintética',now(),2014,'OEM-FICTICIO-META','b8000000-0000-0000-0000-0000000000a9');
 d:=public.meta_perfis_ficha(l,p);
 perform public.afirma(jsonb_array_length(d)=2 and exists(select 1 from jsonb_array_elements(d) j where j->>'tipo'='montadora' and j->>'nome'='MarcaCK'),'META PERFIL: montadora vinculada à aplicação BR e à pública');
 perform public.afirma(jsonb_array_length(public.meta_perfis_ficha(outra,p))=0,'META PERFIL: outra loja não recebe paleta');
 update public.perfis_visuais set aprovado=false where loja_id=l and escopo_tipo='montadora';
 perform public.afirma(jsonb_array_length(public.meta_perfis_ficha(l,p))=1,'META PERFIL: revogar aprovação retira contexto');
 update public.perfis_visuais set tokens_cor='{"accent":"url(evil)","deep":"#112e4e","soft":"#eaf1f8"}' where loja_id=l and escopo_tipo='marca';
 perform public.afirma(jsonb_array_length(public.meta_perfis_ficha(l,p))=0,'META PERFIL: token arbitrário recusado');
 update public.perfis_visuais set tokens_cor=tokens where loja_id=l and escopo_tipo='marca';
 delete from public.usuarios_loja where loja_id=l and user_id=u;
 perform public.afirma(jsonb_array_length(public.meta_perfis_ficha(l,p))=0,'META PERFIL: aprovação sem lojista vigente não aparece');
 foreach r in array array['anon','authenticated'] loop
  perform public.afirma(not has_function_privilege(r,'public.meta_perfis_ficha(uuid,uuid)','EXECUTE'),'META PERFIL: RPC restrita '||r);
 end loop;
end $meta_perf_teste$;

rollback;
