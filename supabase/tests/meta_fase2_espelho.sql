-- Fase 2, somente banco descartável. Nenhuma chamada Bling.
begin;
insert into public.lojas(id,nome,slug) values
 ('e8200000-0000-0000-0000-000000000001','META sintética A','meta-teste-a'),
 ('e8200000-0000-0000-0000-000000000002','META sintética B','meta-teste-b');
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque) values
 ('e8210000-0000-0000-0000-000000000001','e8200000-0000-0000-0000-000000000001','82101','META-TESTE-1','Peça sintética A','A',23,2),
 ('e8210000-0000-0000-0000-000000000002','e8200000-0000-0000-0000-000000000002','82101','META-TESTE-1','Peça sintética B','A',45,6),
 ('e8210000-0000-0000-0000-000000000003','e8200000-0000-0000-0000-000000000001','82102','META-TESTE-2','Peça excluída','E',12,0);
insert into public.produto_automacao(produto_id,loja_id,pausado) values
 ('e8210000-0000-0000-0000-000000000001','e8200000-0000-0000-0000-000000000001',true)
 on conflict (produto_id) do update set pausado=true;
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_function_privilege(r,'public.conciliar_identidade_espelho(uuid,text,text,text,jsonb,uuid,boolean)','EXECUTE') then
   raise exception 'RPC de escrita candidata exposta a %',r;
  end if;
 end loop;
 foreach r in array array['anon','authenticated'] loop
  if has_function_privilege(r,'public.meta_diagnostico_espelho(uuid,uuid)','EXECUTE') then
   raise exception 'diagnóstico privado exposto a %',r;
  end if;
 end loop;
 raise notice 'ok conciliação bloqueada e diagnóstico restrito';
end $$;
set local role service_role;
do $$
declare a uuid:='e8200000-0000-0000-0000-000000000001'; b uuid:='e8200000-0000-0000-0000-000000000002'; p uuid:='e8210000-0000-0000-0000-000000000001'; q uuid:='e8210000-0000-0000-0000-000000000003'; d jsonb;
begin
 d:=public.meta_diagnostico_espelho(a,p);
 if (d->>'encontrado')::boolean is distinct from true or (d->>'escrita_liberada')::boolean is distinct from false or (d->>'ativos_sku')::int is distinct from 1 then raise exception 'diagnóstico não isolou a loja: %',d; end if;
 if not (d->'bloqueios' @> '["automacao_pausada","identidade_tecnica_direta_pendente"]'::jsonb) then raise exception 'faltam bloqueios: %',d; end if;
 if d ?| array['preco','estoque','custo','fornecedor','nf'] then raise exception 'campos comerciais no diagnóstico'; end if;
 raise notice 'ok diagnóstico por UUID, pausa e ausência de identidade técnica';
 d:=public.meta_diagnostico_espelho(b,p);
 if (d->>'encontrado')::boolean is distinct from false or d ? 'sku' then raise exception 'vazamento de outro tenant: %',d; end if;
 raise notice 'ok UUID de outra loja não identificado';
 d:=public.meta_diagnostico_espelho(a,q);
 if not (d->'bloqueios' @> '["produto_nao_ativo"]'::jsonb) then raise exception 'excluído não bloqueado: %',d; end if;
 raise notice 'ok excluído bloqueado';
end $$;
reset role;
do $$
begin
 if not exists(select 1 from public.produtos where id='e8210000-0000-0000-0000-000000000001' and bling_id='82101' and preco=23 and estoque=2) then raise exception 'produto alterado'; end if;
 if not exists(select 1 from public.produto_automacao where produto_id='e8210000-0000-0000-0000-000000000001' and pausado) then raise exception 'pausa alterada'; end if;
 raise notice 'ok identidade, saldo, preço e pausa preservados';
end $$;
-- Histórico com SKU distinto (unique index produtos_loja_sku impede SKU duplicado na mesma loja).
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque)
 values ('e8210000-0000-0000-0000-000000000004','e8200000-0000-0000-0000-000000000001','82100','META-TESTE-1-HIST','Peça histórica sintética','E',1,0);
set local role service_role;
do $meta_historico$
declare l uuid:='e8200000-0000-0000-0000-000000000001'; p uuid:='e8210000-0000-0000-0000-000000000001'; h uuid:='e8210000-0000-0000-0000-000000000004'; d jsonb;
begin
 d:=public.meta_diagnostico_espelho(l,p);
 if (d->>'ativos_sku')::int is distinct from 1 or (d->>'historicos_sku')::int is distinct from 0
    or (d->>'escrita_liberada')::boolean is distinct from false then
   raise exception 'FALHOU: diagnóstico histórico %',d;
 end if;
 d:=public.meta_diagnostico_espelho(l,h);
 if d->>'produto_id' is distinct from h::text or not (d->'bloqueios' @> '["produto_nao_ativo"]'::jsonb) then
   raise exception 'FALHOU: registro histórico confundido com ativo %',d;
 end if;
 raise notice 'ok histórico isolado por UUID; produto excluído bloqueado';
end $meta_historico$;
reset role;
do $meta_preserva$
begin
 if not exists(select 1 from public.produtos where id='e8210000-0000-0000-0000-000000000004' and bling_id='82100' and situacao='E')
 or not exists(select 1 from public.produtos where id='e8210000-0000-0000-0000-000000000001' and bling_id='82101' and situacao='A') then
  raise exception 'FALHOU: origem física histórica alterada';
 end if;
 raise notice 'ok origem Bling de ambos os registros preservada';
end $meta_preserva$;
-- META: distinguir a restrição legada da regra candidata da PR 577.
-- Nenhum índice é removido pelo teste. O cenário exato só é aceito se a
-- migration de identidade tiver sido integrada; com a base legada, provar o bloqueio.
do $meta_sku$
declare l uuid:='e8200000-0000-0000-0000-000000000001';
 p uuid:='e8210000-0000-0000-0000-000000000001';
 h uuid:='e8210000-0000-0000-0000-000000000004';
 segundo uuid:='e8210000-0000-0000-0000-000000000005';
 legado boolean:=to_regclass('public.produtos_loja_sku') is not null;
 novo boolean:=to_regclass('public.produtos_loja_sku_ativo_uk') is not null;
 d jsonb; nome_restricao text;
begin
 if legado=novo then raise exception 'FALHOU: estado de índices inesperado'; end if;
 if legado then
  begin
   update public.produtos set sku='META-TESTE-1' where id=h and loja_id=l;
   raise exception 'FALHOU: índice legado aceitou SKU exato duplicado';
  exception when unique_violation then
   get stacked diagnostics nome_restricao=CONSTRAINT_NAME;
   if nome_restricao is distinct from 'produtos_loja_sku' then raise; end if;
  end;
  -- O índice legado só compara texto exato; o diagnóstico já normaliza.
  update public.produtos set sku='meta-teste-1' where id=h and loja_id=l;
  raise notice 'ok índice legado impede histórico exato; variante normalizada é apenas prova parcial, PR 577 pendente';
 else
  update public.produtos set sku='META-TESTE-1' where id=h and loja_id=l;
  raise notice 'ok índice candidato permite histórico com SKU exato e Bling ID distinto';
 end if;
 d:=public.meta_diagnostico_espelho(l,p);
 if (d->>'ativos_sku')::int is distinct from 1 or (d->>'historicos_sku')::int is distinct from 1
 or not (d->'bloqueios' @> '["historico_requer_revisao_documental"]'::jsonb) then
  raise exception 'FALHOU: diagnóstico não reconheceu histórico normalizado: %',d;
 end if;
 if not exists(select 1 from public.produtos where id=h and loja_id=l and bling_id='82100' and situacao='E') then
  raise exception 'FALHOU: identidade física histórica alterada';
 end if;
 if novo then
  begin
   insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao)
   values(segundo,l,'82103',' Meta-Teste-1 ','Outro ativo sintético','A');
   raise exception 'FALHOU: índice candidato aceitou dois ativos normalizados';
  exception when unique_violation then
   get stacked diagnostics nome_restricao=CONSTRAINT_NAME;
   if nome_restricao is distinct from 'produtos_loja_sku_ativo_uk' then raise; end if;
  end;
  raise notice 'ok índice candidato rejeita ambiguidade de ativos normalizados';
 else
  insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao)
   values(segundo,l,'82103',' Meta-Teste-1 ','Outro ativo sintético','A');
  d:=public.meta_diagnostico_espelho(l,p);
  if (d->>'ativos_sku')::int is distinct from 2 or not(d->'bloqueios' @> '["sku_ativo_ambiguo_ou_ausente"]'::jsonb)
    or (d->>'escrita_liberada')::boolean is distinct from false then
   raise exception 'FALHOU: diagnóstico não detectou dois ativos normalizados: %',d;
  end if;
  raise notice 'ok base legada ainda permite ativos normalizados duplicados; diagnóstico bloqueia, não é homologação de escrita';
 end if;
end $meta_sku$;

rollback;
