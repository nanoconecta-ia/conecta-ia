-- MINUTA #576: PostgreSQL descartável, depois de guard e papéis. NÃO é migration.
-- Esta RPC só materializa confirmação cadastral do servidor no espelho, não concede
-- autorização de operação no Bling. O chamador deve preservar o Porteiro e readback.
begin;
grant create on schema nano_lifecycle_interno to nano_lifecycle_escritor;
create function nano_lifecycle_interno.nano_lifecycle_cadastro_cas(
 p_loja uuid,p_execucao uuid,p_geracao bigint,p_produto uuid,p_bling_id text,p_sku text,p_antes jsonb,p_patch jsonb
) returns boolean language plpgsql security definer set search_path='' as $fn$
declare
 permitidos constant text[]:=array['nome','marca','gtin','descricao_curta','descricao_complementar','peso_kg','largura_cm','altura_cm','profundidade_cm','categoria_bling_id'];
 numeros constant text[]:=array['peso_kg','largura_cm','altura_cm','profundidade_cm'];
 k text; v jsonb; atual public.produtos; esperado public.produtos; novo public.produtos; n integer;
begin
 if p_loja is null or p_execucao is null or p_geracao is null or p_geracao<1 or p_produto is null
 or p_bling_id is null or p_bling_id !~ '^[1-9][0-9]{0,19}$'
 or p_sku is null or btrim(p_sku)='' or length(p_sku)>80
 or jsonb_typeof(p_patch) is distinct from 'object' or jsonb_typeof(p_antes) is distinct from 'object'
 or p_patch='{}'::jsonb or (p_patch-permitidos)<>'{}'::jsonb
 or not (p_antes ? 'sincronizado_em') or (p_antes-(array(select jsonb_object_keys(p_patch))||array['sincronizado_em']))<>'{}'::jsonb
 or not (p_antes ?& array(select jsonb_object_keys(p_patch)))
 then raise exception 'contrato CAS inválido' using errcode='22023'; end if;
 if jsonb_typeof(p_antes->'sincronizado_em') not in ('string','null') then raise exception 'snapshot inválido' using errcode='22023'; end if;
 for k,v in select key,value from jsonb_each(p_patch) loop
  if k=any(numeros) then
   if jsonb_typeof(v)<>'number' or (v#>>'{}')::numeric<=0 then raise exception 'medida inválida' using errcode='22023'; end if;
   if jsonb_typeof(p_antes->k) not in ('number','null') then raise exception 'snapshot numérico inválido' using errcode='22023'; end if;
  else
   if jsonb_typeof(v)<>'string' or btrim(v#>>'{}')='' or length(v#>>'{}')>case k when 'nome' then 120 when 'marca' then 100 when 'descricao_curta' then 2000 when 'descricao_complementar' then 12000 else 20 end
    then raise exception 'texto inválido' using errcode='22023'; end if;
   if k='gtin' and (v#>>'{}') !~ '^([0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14})$' then raise exception 'GTIN inválido' using errcode='22023'; end if;
   if k='categoria_bling_id' and (v#>>'{}') !~ '^[1-9][0-9]{0,19}$' then raise exception 'categoria inválida' using errcode='22023'; end if;
   if jsonb_typeof(p_antes->k) not in ('string','null') then raise exception 'snapshot textual inválido' using errcode='22023'; end if;
  end if;
 end loop;
 perform set_config('nano.lifecycle_fence',p_loja::text||':'||p_execucao::text||':'||p_geracao::text,true);
 if not public.nano_lifecycle_fence(p_loja,p_execucao,p_geracao) then raise exception 'reserva inválida' using errcode='42501'; end if;
 select * into atual from public.produtos where loja_id=p_loja and id=p_produto and bling_id=p_bling_id and sku=p_sku and situacao='A' for update;
 if not found then perform set_config('nano.lifecycle_fence','',true); return false; end if;
 esperado:=jsonb_populate_record(null::public.produtos,p_antes);
 novo:=jsonb_populate_record(null::public.produtos,p_patch);
 if atual.sincronizado_em is distinct from esperado.sincronizado_em then perform set_config('nano.lifecycle_fence','',true); return false; end if;
 for k in select jsonb_object_keys(p_patch) loop
  if to_jsonb(atual)->k is distinct from to_jsonb(esperado)->k then perform set_config('nano.lifecycle_fence','',true); return false; end if;
  -- Não aceitar arredondamento/truncamento silencioso pelo tipo da coluna.
  if to_jsonb(novo)->k is distinct from p_patch->k then raise exception 'valor fora da precisão da coluna' using errcode='22023'; end if;
 end loop;
 update public.produtos set
 nome=case when p_patch ? 'nome' then novo.nome else atual.nome end,
 marca=case when p_patch ? 'marca' then novo.marca else atual.marca end,
 gtin=case when p_patch ? 'gtin' then novo.gtin else atual.gtin end,
 descricao_curta=case when p_patch ? 'descricao_curta' then novo.descricao_curta else atual.descricao_curta end,
 descricao_complementar=case when p_patch ? 'descricao_complementar' then novo.descricao_complementar else atual.descricao_complementar end,
 peso_kg=case when p_patch ? 'peso_kg' then novo.peso_kg else atual.peso_kg end,
 largura_cm=case when p_patch ? 'largura_cm' then novo.largura_cm else atual.largura_cm end,
 altura_cm=case when p_patch ? 'altura_cm' then novo.altura_cm else atual.altura_cm end,
 profundidade_cm=case when p_patch ? 'profundidade_cm' then novo.profundidade_cm else atual.profundidade_cm end,
 categoria_bling_id=case when p_patch ? 'categoria_bling_id' then novo.categoria_bling_id else atual.categoria_bling_id end
 where loja_id=p_loja and id=p_produto and bling_id=p_bling_id and sku=p_sku and situacao='A';
 get diagnostics n=row_count;
 if n<>1 or not public.nano_lifecycle_fence(p_loja,p_execucao,p_geracao) then raise exception 'CAS não confirmado' using errcode='42501'; end if;
 perform set_config('nano.lifecycle_fence','',true);
 return true;
end $fn$;
alter function nano_lifecycle_interno.nano_lifecycle_cadastro_cas(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb) owner to nano_lifecycle_escritor;
revoke all on function nano_lifecycle_interno.nano_lifecycle_cadastro_cas(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function nano_lifecycle_interno.nano_lifecycle_cadastro_cas(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb) to service_role;
revoke create on schema nano_lifecycle_interno from nano_lifecycle_escritor;
create function public.nano_lifecycle_cadastro_cas(p_loja uuid,p_execucao uuid,p_geracao bigint,p_produto uuid,p_bling_id text,p_sku text,p_antes jsonb,p_patch jsonb)
returns boolean language sql security invoker set search_path='' as $fn$
 select nano_lifecycle_interno.nano_lifecycle_cadastro_cas(p_loja,p_execucao,p_geracao,p_produto,p_bling_id,p_sku,p_antes,p_patch)
$fn$;
revoke all on function public.nano_lifecycle_cadastro_cas(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.nano_lifecycle_cadastro_cas(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb) to service_role;
commit;
