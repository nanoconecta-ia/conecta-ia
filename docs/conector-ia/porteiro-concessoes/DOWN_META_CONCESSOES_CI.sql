\set ON_ERROR_STOP on
-- DOWN experimental EXCLUSIVO para o CI descartável, não para banco hospedado.
-- Exige snapshot das duas RPCs canônicas feito antes do UP no MESMO banco.
-- Invocar com: psql -v meta_rpc_base=/caminho/snapshot.sql -f <este arquivo>
-- A recusa por histórico é deliberada; não existe autorização de expurgo.
begin;
do $$
begin
 if current_database()<>'conecta_teste' or current_user<>'postgres'
 or inet_server_addr() is distinct from '127.0.0.1'::inet then
  raise exception 'DOWN exclusivo do PostgreSQL descartável local';
 end if;
end $$;
lock table private.mcp_concessoes,private.mcp_concessao_alvos,private.mcp_concessao_consumos in access exclusive mode;
do $$
begin
 if exists(select 1 from private.mcp_concessoes)
 or exists(select 1 from private.mcp_concessao_alvos)
 or exists(select 1 from private.mcp_concessao_consumos) then
  raise exception 'META DOWN bloqueado: histórico de concessões deve ser preservado';
 end if;
end $$;
-- As funções públicas existentes são restauradas por CREATE OR REPLACE,
-- sem DROP e sem GRANT. O teste compara corpo, OID, owner e ACL.
\i :meta_rpc_base
drop trigger mcp_concessao_serializa_identidade on public.produtos;
drop trigger mcp_concessao_serializa_pausa on public.produto_automacao;
drop trigger mcp_concessao_serializa_trava on public.produto_travas;
drop trigger mcp_concessao_serializa_fila on public.enriquecimento_tarefas;
drop function public.mcp_concessao_previa(uuid,uuid,text,uuid[]);
drop function public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],integer,integer);
drop function public.mcp_concessao_listar(uuid,uuid);
drop function public.mcp_concessao_revogar(uuid,uuid,uuid);
drop function private.meta_aplicacao_evidencia(uuid,uuid,uuid,integer,text,jsonb);
drop function private.meta_descricao_fiel(uuid,uuid,text,text,text);
drop function private.mcp_fonte_valida(text);
drop function private.mcp_concessao_campo(text,jsonb);
drop function private.mcp_concessao_vigente(uuid,text,uuid,uuid,text);
drop function private.mcp_concessao_cota(uuid,uuid);
drop function private.mcp_concessao_credencial(uuid,uuid,text);
drop function private.mcp_gtin_valido(text);
drop function private.mcp_serializar_escritor_loja();
drop table private.mcp_concessao_consumos;
drop table private.mcp_concessao_alvos;
drop table private.mcp_concessoes;
drop function private.mcp_concessao_integridade_vinculo();
commit;
