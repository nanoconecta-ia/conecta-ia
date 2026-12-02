-- Reversão de emergência restritiva, preservando auditoria. Não reabre a via avulsa.
-- Reversão transacional: fechar concessões e impedir novas autorizações.
-- A restauração exata da implementação anterior, que dispensava concessão,
-- só pode ser aprovada separadamente. Reinstalar a candidata reativa apenas
-- a possibilidade de o lojista conceder de novo, não a concessão antiga.
begin;
update private.mcp_concessoes set revogado_em=clock_timestamp() where revogado_em is null and valido_ate>clock_timestamp();
update public.enriquecimento_tarefas t set status='falhou',concluido_em=clock_timestamp(),lease_por=null,lease_ate=null
where t.status in ('na_fila','reivindicada') and exists(select 1 from private.mcp_concessao_alvos a join private.mcp_concessoes g on g.id=a.concessao_id where a.tarefa_id=t.id and a.produto_id=t.produto_id and g.loja_id=t.loja_id and g.agente=t.mcp_agente_autorizado);
create or replace function public.mcp_concessao_confirmar(p_loja uuid,p_usuario uuid,p_agente text,p_prev jsonb,p_campos text[],p_limite int,p_minutos int)
returns jsonb language sql security invoker set search_path='' as $$select jsonb_build_object('erro','Concessões suspensas para revisão.')$$;
-- Preservar triggers enquanto RPCs de reserva/proposta estão instaladas.
-- Remoção estrutural exige troca das RPCs na mesma transação.
commit;
