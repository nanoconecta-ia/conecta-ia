#!/usr/bin/env bash
# Teste da migration efetiva, sem importar minuta nem recriar função.
# O cluster é descartável e deve ser eliminado pelo CI; não apagar histórico
# sintético para fazer cleanup caso a retenção imponha FK RESTRICT.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${PGHOST:-}" == localhost && "${PGDATABASE:-}" == conecta_teste ]] || { echo 'Ambiente descartável do CI obrigatório'; exit 1; }
export PGOPTIONS='-c statement_timeout=20000'
sql(){ psql -XqAt -v ON_ERROR_STOP=1 -c "$1"; }
afirma(){ [[ "$2" == "$3" ]] || { echo "FALHOU: $1 esperado $3 obtido $2"; exit 1; }; echo "ok: $1"; }
afirma 'migration efetiva presente' "$(sql "select (to_regclass('private.mcp_concessoes') is not null and to_regprocedure('public.mcp_concessao_confirmar(uuid,uuid,text,jsonb,text[],integer,integer)') is not null)::text")" true
A=fa661000-0000-0000-0000-000000000001
B=fa661000-0000-0000-0000-000000000002
U=fa661000-0000-0000-0000-000000000003
P=fa661000-0000-0000-0000-000000000004
Q=fa661000-0000-0000-0000-000000000005
R=fa661000-0000-0000-0000-000000000006
D1=mcp:fa661000-0000-0000-0000-000000000007
D2=oauth:fa661000-0000-0000-0000-000000000008
D3=mcp:fa661000-0000-0000-0000-000000000009
DEV=fa661000-0000-0000-0000-000000000010
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
afirma 'fixture inédita (não limpar histórico para repetir)' "$(sql "select count(*) from public.lojas where id in ('$A','$B')")" 0
sql "insert into public.lojas(id,nome,slug) values ('$A','CI META 661 A','ci-meta-661-a'),('$B','CI META 661 B','ci-meta-661-b');
insert into public.usuarios_loja(loja_id,user_id,papel) values ('$A','$U','lojista'),('$B','$U','lojista');
insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em) values
 ('${D1#mcp:}','$A','CI GPT',repeat('1',64),array['propor'],'$U',now()+interval '1 hour'),
 ('${D3#mcp:}','$B','CI outra loja',repeat('2',64),array['propor'],'$U',now()+interval '1 hour');
insert into public.pair_dispositivos(id,loja_id,usuario_id,nome,tipo) values ('$DEV','$A','$U','CI Claude OAuth','agente_externo');
insert into public.pair_sessoes(id,loja_id,usuario_id,dispositivo_id,token_hash,sal_hash,escopos,expira_em,limite_ate,recurso,oauth_cliente_hash) values ('${D2#oauth:}','$A','$U','$DEV',repeat('3',64),repeat('4',64),array['mcp:propor'],now()+interval '1 hour',now()+interval '2 hours','conector-mcp',repeat('5',64));
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values ('$P','$A','66101','CI-661-A','Peça A','A'),('$Q','$A','66102','CI-661-B','Peça B','A'),('$R','$B','66101','CI-661-A','Outra loja','A');" >/dev/null
autoriza(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_concessao_confirmar('$1','$U','$2',public.mcp_concessao_previa('$1','$U','$2',array['$3'::uuid])->'tarefas',array['codigo:oem'],1,15)"; }
ok_json(){ [[ "$1" == *'"ok": true'* ]] || { echo "FALHOU: esperado sucesso: $1"; exit 1; }; }
ok_json "$(autoriza "$A" "$D1" "$P")"
ok_json "$(autoriza "$A" "$D2" "$Q")"
ok_json "$(autoriza "$B" "$D3" "$R")"
T=$(sql "select id from public.enriquecimento_tarefas where loja_id='$A' and produto_id='$P'")
W=$(sql "select id from public.enriquecimento_tarefas where loja_id='$A' and produto_id='$Q'")
V=$(sql "select id from public.enriquecimento_tarefas where loja_id='$B' and produto_id='$R'")
claim(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_reservar_tarefa_individual('$1','$2','$3','$4','$5')"; }
# Barreira real: ambas as sessões devem aguardar o advisory da loja A.
# Não aumentar o lock_timeout de 3s da função. Liberação em 1,5s.
PGAPPNAME=meta661_barreira psql -XqAt -v ON_ERROR_STOP=1 -c "begin; select pg_advisory_xact_lock(hashtextextended('mcp_executor_loja:'||'$A',0)); select pg_sleep(1.5); commit" > "$tmp/barreira" & h=$!
for i in $(seq 1 60); do
 [[ "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta661_barreira' and l.locktype='advisory' and l.granted")" == 1 ]] && break
 sleep .02
done
afirma 'barreira adquirida' "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta661_barreira' and l.locktype='advisory' and l.granted")" 1
PGAPPNAME=meta661_gpt claim "$A" "$D1" "$T" "$P" CI-661-A > "$tmp/gpt" & a=$!
PGAPPNAME=meta661_claude claim "$A" "$D2" "$W" "$Q" CI-661-B > "$tmp/claude" & b=$!
PGAPPNAME=meta661_outra claim "$B" "$D3" "$V" "$R" CI-661-A > "$tmp/outra" & c=$!
esperaram=0
for i in $(seq 1 60); do
 if [[ "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name in ('meta661_gpt','meta661_claude') and l.locktype='advisory' and not l.granted")" == 2 ]]; then esperaram=1; break; fi
 sleep .02
done
wait "$h"; wait "$a"; wait "$b"; wait "$c"
afirma 'duas sessões simultâneas disputaram a loja' "$esperaram" 1
afirma 'um único vencedor' "$(grep -h -c '"ok": true' "$tmp/gpt" "$tmp/claude" | awk '{s+=$1} END{print s}')" 1
afirma 'recusa explícita da outra reserva' "$(grep -h -c 'Loja possui outra reserva MCP vigente' "$tmp/gpt" "$tmp/claude" | awk '{s+=$1} END{print s}')" 1
afirma 'uma tentativa loja A' "$(sql "select sum(tentativas) from public.enriquecimento_tarefas where id in ('$T','$W')")" 1
afirma 'um consumo loja A' "$(sql "select count(*) from private.mcp_concessao_consumos where loja_id='$A'")" 1
ok_json "$(cat "$tmp/outra")"
afirma 'outra loja mantém reserva independente' "$(sql "select count(*) from public.enriquecimento_tarefas where id='$V' and tentativas=1 and lease_por='$D3'")" 1
vencedora=$(sql "select id from public.enriquecimento_tarefas where id in ('$T','$W') and status='reivindicada'")
dono=$(sql "select lease_por from public.enriquecimento_tarefas where id='$vencedora'")
prazo=$(sql "select lease_ate from public.enriquecimento_tarefas where id='$vencedora'")
if [[ "$vencedora" == "$T" ]]; then vprod=$P; vsku=CI-661-A; lprod=$Q; lsku=CI-661-B; lt=$W; ld=$D2
else vprod=$Q; vsku=CI-661-B; lprod=$P; lsku=CI-661-A; lt=$T; ld=$D1; fi
ok_json "$(claim "$A" "$dono" "$vencedora" "$vprod" "$vsku")"
afirma 'retry preserva prazo' "$(sql "select lease_ate from public.enriquecimento_tarefas where id='$vencedora'")" "$prazo"
afirma 'retry preserva consumo' "$(sql "select count(*) from private.mcp_concessao_consumos where loja_id='$A'")" 1
# Expiração sintética da lease, não da concessão; não apagar tentativa.
sql "update public.enriquecimento_tarefas set lease_ate=clock_timestamp()-interval '1 second' where id='$vencedora'" >/dev/null
ok_json "$(claim "$A" "$ld" "$lt" "$lprod" "$lsku")"
afirma 'outra credencial assume depois de expirar lease' "$(sql "select count(*) from public.enriquecimento_tarefas where loja_id='$A' and status='reivindicada' and lease_ate>clock_timestamp()")" 1
afirma 'histórico das duas tentativas preservado' "$(sql "select sum(tentativas) from public.enriquecimento_tarefas where id in ('$T','$W')")" 2
afirma 'dois consumos de agentes distintos' "$(sql "select count(*) from private.mcp_concessao_consumos where loja_id='$A'")" 2
echo 'Provas de concorrência na migration efetiva concluídas; destruir o banco descartável, não apagar histórico.'

# Controles legados pós-P2: usar a terceira loja e sua concessão efetiva,
# sem reset de tentativas, sem apagar história, sem restaurar RPC antiga.
recusa_json(){ [[ "$1" == *'"erro"'* && "$1" != *'"ok": true'* ]] || { echo "FALHOU: esperava recusa: $1"; exit 1; }; }
contexto(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.meta_contexto_reserva('$1','$2','$3','$4','$5',$6)"; }
propor_b(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_propor_reserva('$B','$D3','$V',$1,'codigo_propor',jsonb_build_object('p_loja','$B','p_produto','$R','p_bling_id','66101','p_sku','CI-661-A','p_tipo','oem','p_valor','$2','p_fonte','Manual técnico sintético p. 10','p_confianca',0.8))"; }
concluir_b(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_concluir_reserva('$B','$1','$V',$2,'propostas')"; }
prazo_b=$(sql "select lease_ate from public.enriquecimento_tarefas where id='$V'")
ctx=$(contexto "$B" "$D3" "$V" "$R" CI-661-A 1)
ok_json "$ctx"
[[ "$ctx" == *'"escrita_liberada": false'* && "$ctx" == *'"publicacao_liberada": false'* ]]
recusa_json "$(contexto "$B" "$D1" "$V" "$R" CI-661-A 1)"
recusa_json "$(contexto "$B" "$D3" "$V" "$R" CI-661-A 2)"
recusa_json "$(contexto "$A" "$D3" "$V" "$R" CI-661-A 1)"
recusa_json "$(contexto "$B" "$D3" "$V" "$P" CI-661-A 1)"
recusa_json "$(contexto "$B" "$D3" "$V" "$R" CI-661 1)"
afirma 'contexto não modifica tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$V'")" 1
afirma 'contexto não renova prazo' "$(sql "select lease_ate from public.enriquecimento_tarefas where id='$V'")" "$prazo_b"
recusa_json "$(concluir_b "$D3" 1)"
# Pausa ainda não confirmada, com advisory já adquirido pelo trigger de escritor.
PGAPPNAME=meta661_pausa psql -XqAt -v ON_ERROR_STOP=1 -c "begin; insert into public.produto_automacao(loja_id,produto_id,pausado) values ('$B','$R',true); select pg_sleep(1.5); commit" > "$tmp/pausa" & h=$!
for i in $(seq 1 60); do
 [[ "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta661_pausa' and l.locktype='advisory' and l.granted")" == 1 ]] && break
 sleep .02
done
afirma 'pausa concorrente detém advisory' "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta661_pausa' and l.locktype='advisory' and l.granted")" 1
PGAPPNAME=meta661_proposta_pausa propor_b 1 CI-661-PAUSA > "$tmp/proposta-pausa" & a=$!
esperou=0
for i in $(seq 1 60); do
 if [[ "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta661_proposta_pausa' and l.locktype='advisory' and not l.granted")" == 1 ]]; then esperou=1; break; fi
 sleep .02
done
wait "$h"; wait "$a"
afirma 'proposta aguardou commit da pausa' "$esperou" 1
recusa_json "$(cat "$tmp/proposta-pausa")"
[[ "$(cat "$tmp/proposta-pausa")" == *'pausado ou travado'* ]]
afirma 'proposta durante pausa não persistiu' "$(sql "select count(*) from public.produto_codigos where produto_id='$R' and valor='CI-661-PAUSA'")" 0
recusa_json "$(contexto "$B" "$D3" "$V" "$R" CI-661-A 1)"
afirma 'pausa preservou prazo e tentativa' "$(sql "select tentativas||':'||lease_ate from public.enriquecimento_tarefas where id='$V'")" "1:$prazo_b"
sql "delete from public.produto_automacao where loja_id='$B' and produto_id='$R'; update public.produtos set sku='CI-661-MUDOU' where id='$R'" >/dev/null
recusa_json "$(propor_b 1 CI-661-IDENTIDADE)"
afirma 'identidade divergente não persistiu' "$(sql "select count(*) from public.produto_codigos where produto_id='$R' and valor='CI-661-IDENTIDADE'")" 0
sql "update public.produtos set sku='CI-661-A' where id='$R'" >/dev/null
# Expirar e retomar duas vezes com a mesma autorização. Jamais zerar tentativas.
for tentativa in 2 3; do
 sql "update public.enriquecimento_tarefas set lease_ate=clock_timestamp()-interval '1 second' where id='$V'" >/dev/null
 ok_json "$(claim "$B" "$D3" "$V" "$R" CI-661-A)"
 afirma 'retomada da mesma concessão' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$V'")" "$tentativa"
done
afirma 'retomadas não duplicaram consumo' "$(sql "select count(*) from private.mcp_concessao_consumos where loja_id='$B'")" 1
recusa_json "$(propor_b 1 CI-661-TENTATIVA-ANTIGA)"
ok_json "$(propor_b 3 CI-661-OEM)"
afirma 'proposta atribuída exclusivamente à tentativa 3' "$(sql "select count(*) from public.produto_codigos where produto_id='$R' and valor='CI-661-OEM' and mcp_tarefa_id='$V' and mcp_tentativa=3 and mcp_agente='$D3' and status='a_confirmar'")" 1
recusa_json "$(concluir_b "$D1" 3)"
recusa_json "$(concluir_b "$D3" 2)"
sql "update public.enriquecimento_tarefas set lease_ate=clock_timestamp()-interval '1 second' where id='$V'" >/dev/null
recusa_json "$(claim "$B" "$D3" "$V" "$R" CI-661-A)"
afirma 'quarta tentativa recusada sem perda do histórico' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$V'")" 3
# Revogação concorrente de credencial da loja A: não deve consumir nova tentativa.
atual=$(sql "select tentativas from public.enriquecimento_tarefas where id='$lt'")
sql "update public.enriquecimento_tarefas set lease_ate=clock_timestamp()-interval '1 second' where id='$lt'" >/dev/null
if [[ "$ld" == mcp:* ]]; then
 revoga="update public.loja_mcp_chaves set revogada_em=clock_timestamp() where id='${ld#mcp:}'"
else
 revoga="update public.pair_sessoes set revogado_em=clock_timestamp() where id='${ld#oauth:}'"
fi
PGAPPNAME=meta661_revoga psql -XqAt -v ON_ERROR_STOP=1 -c "begin; $revoga; select pg_sleep(1.5); commit" > "$tmp/revoga" & h=$!
for i in $(seq 1 60); do
 [[ "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta661_revoga' and l.relation in ('public.loja_mcp_chaves'::regclass,'public.pair_sessoes'::regclass) and l.mode='RowExclusiveLock' and l.granted")" == 1 ]] && break
 sleep .02
done
afirma 'revogação concorrente iniciou antes da reserva' "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta661_revoga' and l.relation in ('public.loja_mcp_chaves'::regclass,'public.pair_sessoes'::regclass) and l.mode='RowExclusiveLock' and l.granted")" 1
recusa_json "$(claim "$A" "$ld" "$lt" "$lprod" "$lsku")"
wait "$h"
afirma 'revogação concorrente não consumiu tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$lt'")" "$atual"
echo 'Provas legadas pós-P2: contexto, pausa, identidade, três tentativas e revogação executadas.'
