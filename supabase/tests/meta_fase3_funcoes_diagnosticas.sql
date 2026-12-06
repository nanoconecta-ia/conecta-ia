-- Testes das funções diagnósticas META: aplicações, intercâmbio, EPC, perfis, sync.
-- Executado em banco descartável via rodar_local.sh. Sem dados de produção.
begin;

-- Seed: lojas, montadoras, modelos, gerações, versões, motores
insert into public.lojas(id,nome,slug) values
  ('f8300000-0000-0000-0000-000000000001','Loja META T3','meta-teste-t3');

insert into public.montadoras(id,nome) values
  ('f8310000-0000-0000-0000-000000000001','Hyundai');
insert into public.modelos(id,montadora_id,categoria,nome) values
  ('f8320000-0000-0000-0000-000000000001','f8310000-0000-0000-0000-000000000001','utilitario','HR');
insert into public.geracoes(id,modelo_id,ordem,descricao) values
  ('f8330000-0000-0000-0000-000000000001','f8320000-0000-0000-0000-000000000001',1,'1ª geração');
insert into public.versoes(id,geracao_id,nome_comercial,mercado) values
  ('f8340000-0000-0000-0000-000000000001','f8330000-0000-0000-0000-000000000001','HR 2.5 TCI','BR');
-- Seed: fonte (needed before approved motores and versao_motor)
insert into public.fontes(id,tipo,titulo,url) values
  ('f8370000-0000-0000-0000-000000000001','epc','EPC Teste','https://example.com/epc');
insert into public.familias_motor(id,nome) values
  ('f8345000-0000-0000-0000-000000000001','D4B');
insert into public.motores(id,familia_id,codigo,cilindrada_cc,combustivel,fonte_id,status) values
  ('f8350000-0000-0000-0000-000000000001','f8345000-0000-0000-0000-000000000001','D4BH',2476,'diesel','f8370000-0000-0000-0000-000000000001','aprovado');
insert into public.versao_motor(versao_id,motor_id,fonte_id,status) values
  ('f8340000-0000-0000-0000-000000000001','f8350000-0000-0000-0000-000000000001','f8370000-0000-0000-0000-000000000001','aprovado');

-- Seed: fabricante e peça
insert into public.fabricantes_peca(id,nome) values
  ('f8360000-0000-0000-0000-000000000001','Trim Go');
insert into public.pecas_ref(id,fabricante_id,codigo,classe,fonte_id,verificado_em,status) values
  ('f8380000-0000-0000-0000-000000000001','f8360000-0000-0000-0000-000000000001','MPN-T3-001','aftermarket_equivalente','f8370000-0000-0000-0000-000000000001',now(),'aprovado');

-- Seed: aplicação técnica
insert into public.pecas_aplicacoes_tecnicas(id,peca_id,versao_id,motor_id,status,mercado,fonte_id,verificado_em,confianca) values
  ('f8390000-0000-0000-0000-000000000001','f8380000-0000-0000-0000-000000000001',
   'f8340000-0000-0000-0000-000000000001','f8350000-0000-0000-0000-000000000001',
   'aprovado','BR','f8370000-0000-0000-0000-000000000001',now(),0.85);

-- Seed: produto no espelho + vínculo direto
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque,publicado) values
  ('f83a0000-0000-0000-0000-000000000001','f8300000-0000-0000-0000-000000000001',
   '99001','META-T3-001','Motor parcial D4BH','A',5500,3,true);
insert into public.produto_pecas_ref(id,loja_id,produto_id,peca_id,relacao,fonte_id,verificado_em,status) values
  ('f83b0000-0000-0000-0000-000000000001','f8300000-0000-0000-0000-000000000001',
   'f83a0000-0000-0000-0000-000000000001','f8380000-0000-0000-0000-000000000001',
   'e_esta_peca','f8370000-0000-0000-0000-000000000001',now(),'aprovado');

-- ===== TESTE 1: meta_matriz_aplicacoes retorna aplicação BR =====
set local role service_role;
do $$
declare
  l uuid := 'f8300000-0000-0000-0000-000000000001';
  p uuid := 'f83a0000-0000-0000-0000-000000000001';
  r jsonb;
begin
  r := public.meta_matriz_aplicacoes(l, p);
  if (r->>'encontrado')::boolean is not true then
    raise exception 'T1: produto não encontrado: %', r;
  end if;
  if jsonb_array_length(r->'brasil') < 1 then
    raise exception 'T1: nenhuma aplicação BR: %', r;
  end if;
  if (r->>'escrita_liberada')::boolean is not false then
    raise exception 'T1: escrita_liberada deveria ser false';
  end if;
  if (r->>'publicacao_liberada')::boolean is not false then
    raise exception 'T1: publicacao_liberada deveria ser false';
  end if;
  if r->'brasil'->0->>'montadora' is distinct from 'Hyundai' then
    raise exception 'T1: montadora incorreta: %', r->'brasil'->0->>'montadora';
  end if;
  raise notice 'ok T1 meta_matriz_aplicacoes retorna aplicação BR com montadora';
end $$;

-- ===== TESTE 2: meta_matriz_aplicacoes isola por loja =====
do $$
declare
  outra_loja uuid := 'f8300000-0000-0000-0000-000000000099';
  p uuid := 'f83a0000-0000-0000-0000-000000000001';
  r jsonb;
begin
  r := public.meta_matriz_aplicacoes(outra_loja, p);
  if (r->>'encontrado')::boolean is not false then
    raise exception 'T2: vazamento de loja: %', r;
  end if;
  raise notice 'ok T2 meta_matriz_aplicacoes isolada por loja';
end $$;

-- ===== TESTE 3: meta_matriz_intercambio sem cruzamento =====
do $$
declare
  l uuid := 'f8300000-0000-0000-0000-000000000001';
  p uuid := 'f83a0000-0000-0000-0000-000000000001';
  r jsonb;
begin
  r := public.meta_matriz_intercambio(l, p);
  if (r->>'encontrado')::boolean is not true then
    raise exception 'T3: produto não encontrado';
  end if;
  if jsonb_array_length(r->'referencias_documentadas') <> 0 then
    raise exception 'T3: referências inesperadas sem cruzamento seed: %', r;
  end if;
  if (r->>'escrita_liberada')::boolean is not false then
    raise exception 'T3: escrita_liberada deveria ser false';
  end if;
  raise notice 'ok T3 meta_matriz_intercambio sem cruzamentos';
end $$;

-- ===== TESTE 4: meta_matriz_epc sem prancha (retorna array vazio) =====
do $$
declare
  l uuid := 'f8300000-0000-0000-0000-000000000001';
  p uuid := 'f83a0000-0000-0000-0000-000000000001';
  r jsonb;
begin
  r := public.meta_matriz_epc(l, p);
  if (r->>'encontrado')::boolean is not true then
    raise exception 'T4: produto não encontrado';
  end if;
  if jsonb_array_length(r->'nos') <> 0 then
    raise exception 'T4: nós inesperados sem prancha: %', r;
  end if;
  if (r->>'midia_liberada')::boolean is not false then
    raise exception 'T4: midia_liberada deveria ser false';
  end if;
  raise notice 'ok T4 meta_matriz_epc sem pranchas retorna vazio';
end $$;

-- ===== TESTE 5: sync_pode_sobrescrever — campo ERP sempre true =====
do $$
declare
  p uuid := 'f83a0000-0000-0000-0000-000000000001';
begin
  update public.produtos set enriquecido_em = now() - interval '1 hour',
    sincronizado_em = now() - interval '2 hours' where id = p;
  if not public.sync_pode_sobrescrever(p, 'preco') then
    raise exception 'T5: preco deveria ser sempre sobrescrevível';
  end if;
  if not public.sync_pode_sobrescrever(p, 'estoque') then
    raise exception 'T5: estoque deveria ser sempre sobrescrevível';
  end if;
  if not public.sync_pode_sobrescrever(p, 'ncm') then
    raise exception 'T5: ncm deveria ser sempre sobrescrevível';
  end if;
  raise notice 'ok T5 sync_pode_sobrescrever campos ERP sempre true';
end $$;

-- ===== TESTE 6: sync_pode_sobrescrever — campo enriquecido preservado =====
do $$
declare
  p uuid := 'f83a0000-0000-0000-0000-000000000001';
begin
  update public.produtos set enriquecido_em = now(),
    sincronizado_em = now() - interval '1 hour' where id = p;
  if public.sync_pode_sobrescrever(p, 'descricao_tecnica') then
    raise exception 'T6: campo enriquecido deveria ser preservado quando enriquecimento é mais recente';
  end if;
  raise notice 'ok T6 sync_pode_sobrescrever preserva enriquecimento recente';
end $$;

-- ===== TESTE 7: sync_pode_sobrescrever — sem enriquecimento permite tudo =====
do $$
declare
  p uuid := 'f83a0000-0000-0000-0000-000000000001';
begin
  update public.produtos set enriquecido_em = null where id = p;
  if not public.sync_pode_sobrescrever(p, 'descricao_tecnica') then
    raise exception 'T7: sem enriquecimento deveria permitir sobrescrever qualquer campo';
  end if;
  raise notice 'ok T7 sync_pode_sobrescrever sem enriquecimento permite tudo';
end $$;

-- ===== TESTE 8: acesso negado para anon/authenticated =====
reset role;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if has_function_privilege(r, 'public.meta_matriz_aplicacoes(uuid,uuid)', 'EXECUTE') then
      raise exception 'T8: meta_matriz_aplicacoes exposta a %', r;
    end if;
    if has_function_privilege(r, 'public.meta_matriz_intercambio(uuid,uuid)', 'EXECUTE') then
      raise exception 'T8: meta_matriz_intercambio exposta a %', r;
    end if;
    if has_function_privilege(r, 'public.meta_matriz_epc(uuid,uuid)', 'EXECUTE') then
      raise exception 'T8: meta_matriz_epc exposta a %', r;
    end if;
    if has_function_privilege(r, 'public.meta_perfis_ficha(uuid,uuid)', 'EXECUTE') then
      raise exception 'T8: meta_perfis_ficha exposta a %', r;
    end if;
    if has_function_privilege(r, 'public.sync_pode_sobrescrever(uuid,text)', 'EXECUTE') then
      raise exception 'T8: sync_pode_sobrescrever exposta a %', r;
    end if;
  end loop;
  raise notice 'ok T8 todas as funções diagnósticas inacessíveis a anon/authenticated';
end $$;

-- ===== TESTE 9: hologramas_epc RLS para anon =====
do $$
begin
  if not exists(select 1 from pg_tables where schemaname='public' and tablename='hologramas_epc' and rowsecurity) then
    raise exception 'T9: RLS ausente em hologramas_epc';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='hologramas_epc' and policyname='hologramas_epc_publicos') then
    raise exception 'T9: policy anon ausente em hologramas_epc';
  end if;
  raise notice 'ok T9 hologramas_epc RLS com policy pública para ativos';
end $$;

-- ===== TESTE 10: categoria_atributos seeds existem =====
do $$
declare n int;
begin
  select count(*) into n from public.categoria_atributos;
  if n < 6 then
    raise exception 'T10: esperados pelo menos 6 atributos seed, encontrados %', n;
  end if;
  raise notice 'ok T10 categoria_atributos tem % seeds', n;
end $$;

-- ===== TESTE 11: reconciliacao META Fase 6 — infra canonica, sem autoridades paralelas =====
-- A Fase 6 reconciliada (migration 20261205100011) NAO cria nano_fila, mcp_escopos,
-- porteiro_regras nem porteiro_resultados: reusa a fila/Porteiro/Policy Engine ja existentes.
-- Mandato §4: nao criar segunda fila, segundo Porteiro nem base paralela de autoridade.
-- Os antigos T11/T12/T13 (que exigiam essas tabelas paralelas) foram substituidos por
-- esta prova positiva da arquitetura reconciliada. Nao recriar as estruturas paralelas.
do $$
begin
  if to_regclass('public.porteiro_regras') is not null
     or to_regclass('public.porteiro_resultados') is not null
     or to_regclass('public.mcp_escopos') is not null
     or to_regclass('public.nano_fila') is not null then
    raise exception 'T11: estrutura experimental paralela presente — Fase 6 deve reusar a infra canonica';
  end if;
  if to_regclass('public.enriquecimento_tarefas') is null
     or to_regclass('public.produto_travas') is null
     or to_regclass('public.produto_automacao') is null then
    raise exception 'T11: infraestrutura canonica do Porteiro ausente';
  end if;
  raise notice 'ok T11 Fase 6 reconciliada: sem autoridades paralelas, infra canonica presente';
end $$;

-- ===== TESTE 14: divergencias_espelho view funciona =====
do $$
declare n int;
begin
  select count(*) into n from public.divergencias_espelho where loja_id = 'f8300000-0000-0000-0000-000000000001';
  if n < 1 then
    raise exception 'T14: view divergencias_espelho vazia';
  end if;
  raise notice 'ok T14 divergencias_espelho retorna % linhas', n;
end $$;

rollback;
