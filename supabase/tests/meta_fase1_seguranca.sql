-- Executado por supabase/tests/rodar_tudo.sh em banco descartável.
-- Sem dados de produção. Testes falham de forma explícita.
begin;
do $$
declare t text; r text; p text;
begin
  foreach t in array array['evidencias','produto_industrial','produto_loja_industrial','publicacoes','pranchas_epc','nos_pnc','perfis_visuais'] loop
    if not exists (select 1 from pg_tables where schemaname='public' and tablename=t and rowsecurity) then
      raise exception 'RLS ausente: %', t;
    end if;
    foreach r in array array['anon','authenticated'] loop
      foreach p in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
        if has_table_privilege(r, 'public.'||t, p) then
          raise exception 'acesso direto indevido: % % %', r,t,p;
        end if;
      end loop;
    end loop;
    if exists(select 1 from pg_policies where schemaname='public' and tablename=t) then
      raise exception 'política direta inesperada: %',t;
    end if;
    raise notice 'ok RLS e privilégios %', t;
  end loop;
end $$;
-- Copia CHECKs, NOT NULL e DEFAULT, não FKs: não mascara falhas com FK inexistente.
create temp table teste_publicacao (like public.publicacoes including defaults including constraints including indexes);
create temp table teste_evidencia (like public.evidencias including defaults including constraints);
do $$
declare l uuid := gen_random_uuid(); p uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
begin
  insert into teste_publicacao(loja_id,produto_id,slug) values(l,p,'ficha-mestre');
  if not exists(select 1 from teste_publicacao where modo='catalogo_informativo' and noindex and estado='rascunho') then
    raise exception 'defaults não seguros';
  end if;
  insert into teste_publicacao(loja_id,produto_id,aplicacao_id,slug) values(l,p,a,'ficha-aplicacao-a'),(l,p,b,'ficha-aplicacao-b');
  if (select count(*) from teste_publicacao where produto_id=p) <> 3 then raise exception 'modelo 1:N inválido'; end if;
  begin
    insert into teste_publicacao(loja_id,produto_id,slug) values(l,p,'segunda-ficha-mestre');
    raise exception 'aceitou segunda ficha mestre';
  exception when unique_violation then null; end;
  begin
    insert into teste_publicacao(loja_id,produto_id,aplicacao_id,slug) values(l,p,a,'duplicada-aplicacao');
    raise exception 'aceitou aplicação duplicada';
  exception when unique_violation then null; end;
  begin
    insert into teste_publicacao(loja_id,produto_id,slug) values(l,gen_random_uuid(),'AB');
    raise exception 'aceitou slug inválido';
  exception when check_violation then null; end;
  begin
    insert into teste_publicacao(loja_id,produto_id,slug,modo) values(l,gen_random_uuid(),'modo-errado','outro');
    raise exception 'aceitou modo inválido';
  exception when check_violation then null; end;
  begin
    insert into teste_evidencia(fonte_id,tipo_relacionamento,relacionamento_id,status) values(gen_random_uuid(),'aplicacao',gen_random_uuid(),'invalido');
    raise exception 'aceitou status inválido';
  exception when check_violation then null; end;
  raise notice 'ok publicações 1:N, defaults e rejeições específicas';
end $$;
-- Verifica FKs compostas no esquema real, não apenas no modelo temporário.
do $$
declare t text;
begin
  foreach t in array array['publicacoes','produto_loja_industrial'] loop
    if not exists(select 1 from pg_constraint c where c.conrelid=to_regclass('public.'||t) and c.contype='f' and c.confrelid='public.produtos'::regclass and cardinality(c.conkey)=2 and pg_get_constraintdef(c.oid) like '%FOREIGN KEY (produto_id, loja_id)%') then
      raise exception 'FK de tenant ausente em %', t;
    end if;
    raise notice 'ok FK produto e loja %',t;
  end loop;
end $$;
rollback;
