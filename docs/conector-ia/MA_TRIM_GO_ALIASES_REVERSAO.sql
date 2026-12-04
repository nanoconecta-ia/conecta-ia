-- RASCUNHO: reverte exclusivamente os aliases inseridos pelo seed PR554.
-- Não executar sem autorização. Sem CASCADE e sem alteração do cadastro mestre.
-- IDs determinísticos + evidência + estado evitam apagar aliases preexistentes.
delete from public.marca_aliases a
where a.loja_id='cd9d7570-f095-44f2-be28-b9b9cba6578e'
  and a.marca_id='b1987d1c-4a97-491a-bf46-dcf7ed915626'
  and a.nome_normalizado in ('marca: trim go','trim go','trim go autoparts','trim-go','trimgo','trimgo autoparts')
  and a.id=md5('PR554:trim-go:'||a.loja_id::text||':'||a.nome_normalizado)::uuid
  and a.evidencia like 'PR554:trim-go: %' and a.estado='aprovado';
