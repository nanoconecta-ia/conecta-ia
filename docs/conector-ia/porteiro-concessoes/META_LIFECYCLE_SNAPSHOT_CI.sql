\set ON_ERROR_STOP on
-- Snapshot de autoridade, somente leitura. Este arquivo não instala funções.
do $$begin
 if current_database()<>'conecta_teste' or current_user<>'postgres' then raise exception 'Snapshot exclusivo CI descartável';end if;
 if to_regclass('private.mcp_concessoes') is null or to_regprocedure('private.meta_aplicacao_evidencia(uuid,uuid,uuid,integer,text,jsonb)') is null then raise exception 'P2 efetivo obrigatório';end if;
end$$;
select jsonb_agg(jsonb_build_object('oid',p.oid,'assinatura',p.oid::regprocedure::text,'owner',p.proowner,'acl',p.proacl,'definicao',pg_get_functiondef(p.oid)) order by p.oid)
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where (n.nspname='public' and p.proname in ('mcp_reservar_tarefa_individual','mcp_propor_reserva','mcp_concluir_reserva','mcp_concessao_previa','mcp_concessao_confirmar','mcp_concessao_listar','mcp_concessao_revogar'))
or (n.nspname='private' and (p.proname like 'mcp_concessao_%' or p.proname in ('meta_aplicacao_evidencia','meta_descricao_fiel','meta_fonte_finalidade_br','meta_contexto_veicular_br','meta_dossie_triangular_oem','meta_referencia_direta_dossie')));
