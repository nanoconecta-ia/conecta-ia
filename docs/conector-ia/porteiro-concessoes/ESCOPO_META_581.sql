-- Minuta da reconciliação #555/#581, fora de migrations. Somente teste descartável.
-- Classificador puro: NÃO concede autorização, não consulta nem grava produto.
-- Escopos novos de mídia e bula exigem consentimento específico; não migrar
-- concessões antigas para esses escopos automaticamente.
create function private.mcp_concessao_campo(p_operacao text,p_args jsonb)
returns text language sql immutable security invoker set search_path='' as $$
 select case
 when jsonb_typeof(p_args) is distinct from 'object' then null
 when p_operacao='enriquecimento_propor' then
  case
   when p_args->>'p_campo' in ('peso_kg','dimensoes','marca_peca','categoria_sugerida','descricao_curta','descricao_longa')
    then 'campo:'||(p_args->>'p_campo')
   when p_args->>'p_campo' in ('espec:codigo_motor','espec:valvulas','espec:norma_euro')
    then 'bula:especificacoes'
   else null end
 when p_operacao='codigo_propor' then
  case
   when p_args->>'p_tipo' in ('oem','fabricante') then 'codigo:'||(p_args->>'p_tipo')
   when p_args->>'p_tipo' in ('similar','substituto') then 'codigo:cruzado'
   else null end
 when p_operacao='aplicacao_propor' then 'aplicacao:individual'
 when p_operacao='imagem_propor' then 'imagem:url'
 when p_operacao='bula_propor' then 'bula:rascunho'
 when p_operacao='midia_privada_propor' then
  case
   when p_args->>'p_finalidade'='foto_produto' and p_args->>'p_modo' is null and p_args->>'p_aplicacao_id' is null then 'midia:foto'
   when p_args->>'p_finalidade'='banner' and p_args->>'p_modo'='institucional' and p_args->>'p_aplicacao_id' is null then 'midia:banner'
   when p_args->>'p_finalidade'='banner' and p_args->>'p_modo'='por_veiculo' and nullif(btrim(p_args->>'p_aplicacao_id'),'') is not null then 'midia:banner'
   else null end
 else null end;
$$;
-- Privilégios exclusivamente do novo classificador, sem alterar objetos existentes.
revoke all on function private.mcp_concessao_campo(text,jsonb) from public,anon,authenticated;
grant execute on function private.mcp_concessao_campo(text,jsonb) to service_role;
-- Antes de integrar: validar os campos na lista fechada da concessão e chamar somente
-- após a autorização canônica da reserva, antes de download e de persistência.
-- NULL = recusa. O classificador não substitui nenhum validador da #581.
