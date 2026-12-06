-- Reconciliação de identidade ERP: quando o Bling exclui um produto e recria com novo ID,
-- o espelho fica apontando para o ID excluído. Esta migração cria a infraestrutura para
-- conciliar atomicamente, com aprovação humana e registro de auditoria.
-- Caso de referência: CI000966 (bomba de óleo D4BH) — bling_id 16721691535 (excluído) → 16745831787 (ativo).

-- 1. Tabela de auditoria: registro imutável de cada troca de bling_id
create table if not exists public.auditoria_identidade (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  produto_id uuid not null,
  sku text not null,
  bling_id_anterior text not null,
  bling_id_novo text not null,
  situacao_anterior text,
  situacao_nova text not null default 'A',
  motivo text not null check (length(motivo) between 10 and 2000),
  evidencia jsonb,
  aprovador_id uuid,
  criado_em timestamptz not null default now(),
  foreign key (produto_id, loja_id) references public.produtos(id, loja_id) on delete restrict
);
create index on public.auditoria_identidade (loja_id, produto_id);
create index on public.auditoria_identidade (loja_id, sku);

alter table public.auditoria_identidade enable row level security;
revoke all on public.auditoria_identidade from anon, authenticated;
grant select on public.auditoria_identidade to authenticated;
grant select, insert on public.auditoria_identidade to service_role;
create policy auditoria_identidade_ver on public.auditoria_identidade
  for select to authenticated using (private.pode_ver_loja(loja_id));

-- 2. RPC de conciliação atômica
create or replace function public.conciliar_identidade_espelho(
  p_loja_id uuid,
  p_sku text,
  p_novo_bling_id text,
  p_motivo text,
  p_evidencia jsonb default null,
  p_aprovador_id uuid default null,
  p_despausar boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_produto record;
  v_conflito record;
  v_audit_id uuid;
begin
  -- Validações de entrada
  if p_loja_id is null then
    raise exception 'loja_id obrigatório' using errcode = '22023';
  end if;
  if p_sku is null or length(trim(p_sku)) = 0 then
    raise exception 'SKU obrigatório' using errcode = '22023';
  end if;
  if p_novo_bling_id is null or p_novo_bling_id !~ '^[1-9][0-9]{0,19}$' then
    raise exception 'novo_bling_id inválido' using errcode = '22023';
  end if;
  if p_motivo is null or length(p_motivo) < 10 then
    raise exception 'motivo deve ter ao menos 10 caracteres' using errcode = '22023';
  end if;

  -- Buscar produto atual pelo SKU (lock exclusivo para evitar concorrência)
  select id, loja_id, bling_id, sku, situacao
    into v_produto
    from public.produtos
   where loja_id = p_loja_id and sku = p_sku
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'produto_nao_encontrado',
      'detalhe', 'Nenhum produto com SKU ' || p_sku || ' na loja');
  end if;

  -- Já está com o bling_id correto?
  if v_produto.bling_id = p_novo_bling_id then
    return jsonb_build_object('ok', false, 'erro', 'ja_conciliado',
      'detalhe', 'O espelho já aponta para o bling_id informado');
  end if;

  -- Verificar se o novo bling_id já existe em outra linha da mesma loja
  -- (violaria o unique constraint loja_id + bling_id)
  select id, sku into v_conflito
    from public.produtos
   where loja_id = p_loja_id and bling_id = p_novo_bling_id
     and id <> v_produto.id;

  if found then
    return jsonb_build_object('ok', false, 'erro', 'bling_id_em_uso',
      'detalhe', 'O bling_id ' || p_novo_bling_id || ' já está atribuído ao produto ' || v_conflito.sku,
      'produto_conflitante', v_conflito.id);
  end if;

  -- Atualizar bling_id e situação atomicamente
  update public.produtos
     set bling_id = p_novo_bling_id,
         situacao = 'A',
         sincronizado_em = now()
   where id = v_produto.id and loja_id = p_loja_id;

  -- Registrar auditoria
  insert into public.auditoria_identidade
    (loja_id, produto_id, sku, bling_id_anterior, bling_id_novo,
     situacao_anterior, situacao_nova, motivo, evidencia, aprovador_id)
  values
    (p_loja_id, v_produto.id, p_sku, v_produto.bling_id, p_novo_bling_id,
     v_produto.situacao, 'A', p_motivo, p_evidencia, p_aprovador_id)
  returning id into v_audit_id;

  -- Despausar se solicitado
  if p_despausar then
    update public.produto_automacao
       set pausado = false,
           motivo = 'Despausado pela conciliação de identidade (' || v_audit_id || ')',
           alterado_em = now(),
           alterado_por = p_aprovador_id
     where produto_id = v_produto.id and loja_id = p_loja_id and pausado = true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'produto_id', v_produto.id,
    'sku', p_sku,
    'bling_id_anterior', v_produto.bling_id,
    'bling_id_novo', p_novo_bling_id,
    'situacao_anterior', v_produto.situacao,
    'auditoria_id', v_audit_id,
    'despausado', p_despausar
  );
end;
$$;

-- META P0: a RPC candidata ainda aceita SKU ambíguo e não comprova aprovação humana.
-- Bloquear inclusive service_role e PUBLIC até substituir pelo fluxo autorizado do Porteiro.
-- Não integrar a função ao gateway nem permitir reativação automática.
revoke all on function public.conciliar_identidade_espelho(uuid,text,text,text,jsonb,uuid,boolean) from public, anon, authenticated, service_role;
