-- META Fase 6: teste obrigatório no runner SQL existente; dados sintéticos revertidos.
begin;
do $meta_fase6$
declare t text;
begin
 foreach t in array array['nano_fila','mcp_escopos','porteiro_regras','porteiro_resultados'] loop
  if to_regclass('public.'||t) is not null then raise exception 'FALHOU: estrutura paralela %',t; end if;
 end loop;
 raise notice 'ok META: nenhuma das quatro estruturas paralelas foi criada';
 foreach t in array array['enriquecimento_tarefas','loja_mcp_chaves','pair_sessoes','produto_automacao','produto_travas'] loop
  if to_regclass('public.'||t) is null then raise exception 'FALHOU: autoridade canônica ausente %',t; end if;
 end loop;
 if to_regprocedure('public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,integer,boolean)') is null
 or to_regprocedure('public.mcp_propor_reserva(uuid,text,uuid,integer,text,jsonb)') is null then
  raise exception 'FALHOU: reserva/proposta canônica ausente';
 end if;
 raise notice 'ok META: fila, credenciais, travas e RPCs originais preservadas';
end $meta_fase6$;
insert into public.lojas(id,nome,slug) values
 ('e8260000-0000-0000-0000-000000000001','META fixture F6','meta-f6-reuso-teste');
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,publicado) values
 ('e8261000-0000-0000-0000-000000000001','e8260000-0000-0000-0000-000000000001','82601','META-F6-FISICO','Motor sintético','A',false);
set local role service_role;
do $meta_fisico$
declare l uuid:='e8260000-0000-0000-0000-000000000001'; p uuid:='e8261000-0000-0000-0000-000000000001'; c text; restricao text;
begin
 perform public.enriquecimento_propor(l,p,'espec:codigo_motor','"D4CB"'::jsonb,'Fixture de catálogo',0.4);
 perform public.enriquecimento_propor(l,p,'espec:valvulas','16'::jsonb,'Fixture de catálogo',0.4);
 perform public.enriquecimento_propor(l,p,'espec:norma_euro','"Euro 5"'::jsonb,'Fixture de catálogo',0.4);
 if (select count(*) from public.produto_enriquecimento where loja_id=l and produto_id=p and status='a_confirmar' and fonte is not null and coletado_em is not null)<>3 then
  raise exception 'FALHOU: especificações físicas não permaneceram propostas documentadas';
 end if;
 raise notice 'ok META: três campos físicos registrados exclusivamente como a_confirmar';
 foreach c in array array['preco','estoque','custo','fornecedor','ncm','espec:preco','espec:custo','espec:campo_arbitrario'] loop
  begin
   perform public.enriquecimento_propor(l,p,c,'1'::jsonb,'Fixture negativa',0.4);
   raise exception 'FALHOU: campo fora da lista aceito %',c;
  exception when check_violation then
   get stacked diagnostics restricao=CONSTRAINT_NAME;
   if restricao is distinct from 'produto_enriquecimento_campo_valido' then raise; end if;
  end;
 end loop;
 if (select count(*) from public.produto_enriquecimento where loja_id=l and produto_id=p)<>3 then
  raise exception 'FALHOU: proposta proibida persistida';
 end if;
 raise notice 'ok META: campos comerciais e prefixos arbitrários continuam recusados';
end $meta_fisico$;
reset role;
rollback;
