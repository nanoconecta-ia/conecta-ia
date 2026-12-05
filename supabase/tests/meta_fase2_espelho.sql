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
-- Histórico permanece separado, mesmo SKU e outro ID do ERP.
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque)
 values ('e8210000-0000-0000-0000-000000000004','e8200000-0000-0000-0000-000000000001','82100','META-TESTE-1','Peça histórica sintética','E',1,0);
set local role service_role;
do $meta_historico$
declare l uuid:='e8200000-0000-0000-0000-000000000001'; p uuid:='e8210000-0000-0000-0000-000000000001'; h uuid:='e8210000-0000-0000-0000-000000000004'; d jsonb;
begin
 d:=public.meta_diagnostico_espelho(l,p);
 if (d->>'ativos_sku')::int is distinct from 1 or (d->>'historicos_sku')::int is distinct from 1
    or not (d->'bloqueios' @> '["historico_requer_revisao_documental"]'::jsonb)
    or (d->>'escrita_liberada')::boolean is distinct from false then
   raise exception 'FALHOU: diagnóstico histórico %',d;
 end if;
 d:=public.meta_diagnostico_espelho(l,h);
 if d->>'produto_id' is distinct from h::text or not (d->'bloqueios' @> '["produto_nao_ativo"]'::jsonb) then
   raise exception 'FALHOU: registro histórico confundido com ativo %',d;
 end if;
 raise notice 'ok histórico isolado por UUID; revisão documental obrigatória';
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
rollback;
