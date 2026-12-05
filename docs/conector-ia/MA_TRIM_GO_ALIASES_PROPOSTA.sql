-- RASCUNHO / MIGRAÇÃO DE SEED — PR #554. NÃO aplicar automaticamente.
-- A CLI foi bloqueada por Device Guard; gerar o arquivo timestampado somente em ambiente autorizado.
-- Decisão do lojista 2026-12-02: somente as sete grafias abaixo.
-- Revisão adicional antes da execução em qualquer ambiente: confirmar o vínculo
-- e a identidade do revisor autorizado. Não altera produtos nem a marca mestre.
-- Normalização: lower(btrim(nome)), igual ao filtro atual; as duas grafias
-- Trim Go / TRIM GO ocupam uma única chave. Não remover hífen ou espaços.
-- A tabela exige unicidade (loja_id,nome_normalizado).
-- Executar somente com autorização posterior de aplicação e auditoria,
-- em transação, após configurar mobis.revisor_aliases com o identificador
-- REAL do revisor e mobis.evidencia_aliases com referência verificável da decisão.
begin;
do $seed$
declare
 v_loja uuid := 'cd9d7570-f095-44f2-be28-b9b9cba6578e';
 v_marca uuid := 'b1987d1c-4a97-491a-bf46-dcf7ed915626';
 v_revisor text := nullif(btrim(current_setting('mobis.revisor_aliases',true)),'');
 v_evidencia text := nullif(btrim(current_setting('mobis.evidencia_aliases',true)),'');
 v_aliases text[] := array['MARCA: TRIM GO','Trim Go','TRIM GO','TRIM GO AUTOPARTS','TRIM-GO','TRIMGO','TRIMGO AUTOPARTS'];
begin
 if v_revisor is null or v_evidencia is null then
  raise exception 'Revisor real e evidência da aprovação obrigatórios';
 end if;
 if not exists(select 1 from public.marcas m join public.lojas l on l.id=m.loja_id
   where m.id=v_marca and m.loja_id=v_loja and l.slug='mobis' and l.ativa
     and m.nome='TRIM GO' and m.tipo='peca' and m.status in ('a_confirmar','aprovado')) then
  raise exception 'Cadastro mestre não corresponde à revisão; interromper';
 end if;
 -- Serializa apenas a escrita do registro de aliases durante a futura aplicação.
 lock table public.marca_aliases in share row exclusive mode;
 if exists(select 1 from public.marca_aliases a
   where a.loja_id=v_loja and a.nome_normalizado in
     (select lower(btrim(grafia)) from unnest(v_aliases) as g(grafia))
   and (a.marca_id<>v_marca or a.estado<>'aprovado')) then
  raise exception 'Alias existente conflitante ou não aprovado; revisão manual';
 end if;
 insert into public.marca_aliases(id,loja_id,marca_id,nome_alias,nome_normalizado,evidencia,estado,revisado_por,revisado_em)
 select md5('PR554:trim-go:'||v_loja::text||':'||chave)::uuid,v_loja,v_marca,case when chave='trim go' then 'TRIM GO' else min(grafia) end,
   chave,'PR554:trim-go: Decisão do lojista 2026-12-02; sete grafias explícitas. ' || v_evidencia,
   'aprovado',v_revisor,now()
 from (select grafia,lower(btrim(grafia)) as chave from unnest(v_aliases) as g(grafia)) s
 group by chave
 on conflict(loja_id,nome_normalizado) do nothing;
 if (select count(*) from public.marca_aliases a where a.loja_id=v_loja and a.marca_id=v_marca
    and a.estado='aprovado' and a.nome_normalizado in
       (select lower(btrim(grafia)) from unnest(v_aliases) as g(grafia)))<>6 then
  raise exception 'Contagem inesperada de chaves homologadas';
 end if;
 -- TRIMIGO, Trimigo, TRIMIGO AUTOPARTS: expressamente fora da decisão.
 -- Sem UPDATE em public.marcas ou public.produtos. O nome comercial desejado
 -- é Trim-Go Autoparts; a identidade do cadastro mestre segue a_confirmar.
end $seed$;
-- Rascunho deliberadamente não persistente. Trocar ROLLBACK por COMMIT
-- somente em uma futura aplicação explicitamente autorizada e revisada.
rollback;
