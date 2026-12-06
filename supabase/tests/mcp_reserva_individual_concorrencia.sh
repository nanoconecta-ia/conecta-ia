#!/usr/bin/env bash
# Exclusivamente no PostgreSQL descartável do CI. Sem credenciais ou dados reais.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${PGHOST:-}" == localhost && "${PGDATABASE:-}" == conecta_teste ]] || { echo "Ambiente descartável do CI obrigatório"; exit 1; }
export PGOPTIONS='-c statement_timeout=20000 -c lock_timeout=10000'
A=fa490000-0000-0000-0000-000000000001
B=fa490000-0000-0000-0000-000000000002
P=fa491000-0000-0000-0000-000000000001
Q=fa491000-0000-0000-0000-000000000002
T=fa492000-0000-0000-0000-000000000001
V=fa492000-0000-0000-0000-000000000002
D1=mcp:fa493000-0000-0000-0000-000000000001
D2=oauth:fa493000-0000-0000-0000-000000000002
U=fa494000-0000-0000-0000-000000000001
DEV=fa495000-0000-0000-0000-000000000001
tmp=$(mktemp -d)
sql(){ psql -XqAt -v ON_ERROR_STOP=1 -c "$1"; }
cleanup(){ sql "delete from public.lojas where id in ('$A','$B')" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT
afirma(){ [[ "$2" == "$3" ]] || { echo "FALHOU: $1: esperado $3, obtido $2"; exit 1; }; echo "ok: $1"; }
claim(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_reservar_tarefa_individual('$1','$2','$3','$4','$5')"; }
reset(){ sql "update public.enriquecimento_tarefas set status='na_fila',tentativas=0,lease_por=null,lease_ate=null where id in ('$T','$V')" >/dev/null; }
recusa(){ local r; r=$(claim "$@"); [[ "$r" == *'"erro"'* ]] || { echo "FALHOU: reserva indevida $r"; exit 1; }; }
sql "insert into public.lojas(id,nome,slug) values ('$A','Teste MCP A','teste-mcp-549-a'),('$B','Teste MCP B','teste-mcp-549-b');
insert into public.usuarios_loja(loja_id,user_id,papel) values ('$A','$U','lojista');
insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em) values ('${D1#mcp:}','$A','CI MCP',repeat('a',64),array['propor'],'$U',now()+interval '1 hour');
insert into public.pair_dispositivos(id,loja_id,usuario_id,nome,tipo) values ('$DEV','$A','$U','CI OAuth','agente_externo');
insert into public.pair_sessoes(id,loja_id,usuario_id,dispositivo_id,token_hash,sal_hash,escopos,expira_em,limite_ate,recurso,oauth_cliente_hash) values ('${D2#oauth:}','$A','$U','$DEV',repeat('b',64),repeat('c',64),array['mcp:propor'],now()+interval '1 hour',now()+interval '2 hours','conector-mcp',repeat('d',64));
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values ('$P','$A','54901','TESTE-549/','Peça sintética','A'),('$Q','$B','54902','TESTE-549/','Outra loja','A');
insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,mcp_agente_autorizado,mcp_autorizado_por,mcp_autorizado_em) values ('$T','$A','$P','mcp:cadastro','$D1','$U',now()),('$V','$B','$Q','mcp:cadastro','$D2','$U',now());" >/dev/null

# 1: conexões distintas disputam a mesma linha. Nenhum erro de infraestrutura é aceito.
claim "$A" "$D1" "$T" "$P" 'TESTE-549/' > "$tmp/a" & a=$!
claim "$A" "$D2" "$T" "$P" 'TESTE-549/' > "$tmp/b" & b=$!
wait "$a"; wait "$b"
afirma 'uma credencial vence' "$(grep -h -c '"ok": true' "$tmp/a" "$tmp/b" | awk '{s+=$1} END{print s}')" 1
afirma 'credencial escolhida vence' "$(sql "select lease_por from public.enriquecimento_tarefas where id='$T'")" "$D1"
afirma 'uma tentativa persistida' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 1

# 2: repetição simultânea pelo vencedor mantém o prazo e a tentativa.
dono=$(sql "select lease_por from public.enriquecimento_tarefas where id='$T'")
prazo=$(sql "select lease_ate from public.enriquecimento_tarefas where id='$T'")
claim "$A" "$dono" "$T" "$P" 'TESTE-549/' > "$tmp/a" & a=$!
claim "$A" "$dono" "$T" "$P" 'TESTE-549/' > "$tmp/b" & b=$!
wait "$a"; wait "$b"
afirma 'retry mantém mesma resposta' "$(cmp -s "$tmp/a" "$tmp/b" && echo sim)" sim
afirma 'retry mantém tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 1
afirma 'retry mantém prazo' "$(sql "select lease_ate from public.enriquecimento_tarefas where id='$T'")" "$prazo"
reset

# META #578: duas credenciais válidas, tarefas DIFERENTES, mesma loja.
# O teste original de disputa pela mesma tarefa não prova exclusividade por loja.
R=fa491000-0000-0000-0000-000000000003
W=fa492000-0000-0000-0000-000000000003
D3=mcp:fa493000-0000-0000-0000-000000000003
sql "insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values ('$R','$A','54903','META-EXECUTOR-578','Fixture segundo produto','A');
insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,mcp_agente_autorizado,mcp_autorizado_por,mcp_autorizado_em) values ('$W','$A','$R','mcp:cadastro','$D2','$U',now());
insert into public.usuarios_loja(loja_id,user_id,papel) values ('$B','$U','lojista');
insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em) values ('${D3#mcp:}','$B','CI MCP outra loja',repeat('e',64),array['propor'],'$U',now()+interval '1 hour');
update public.enriquecimento_tarefas set mcp_agente_autorizado='$D3' where id='$V'" >/dev/null
claim "$A" "$D1" "$T" "$P" 'TESTE-549/' > "$tmp/executor-a" & a=$!
claim "$A" "$D2" "$W" "$R" 'META-EXECUTOR-578' > "$tmp/executor-b" & b=$!
claim "$B" "$D3" "$V" "$Q" 'TESTE-549/' > "$tmp/executor-outra-loja" & c=$!
wait "$a"; wait "$b"; wait "$c"
afirma 'META executor: um vencedor entre tarefas distintas da mesma loja' "$(grep -h -c '"ok": true' "$tmp/executor-a" "$tmp/executor-b" | awk '{s+=$1} END{print s}')" 1
afirma 'META executor: recusa explícita da outra reserva' "$(grep -h -c 'Loja possui outra reserva MCP vigente' "$tmp/executor-a" "$tmp/executor-b" | awk '{s+=$1} END{print s}')" 1
afirma 'META executor: uma tentativa consumida na loja A' "$(sql "select sum(tentativas) from public.enriquecimento_tarefas where id in ('$T','$W')")" 1
afirma 'META executor: somente um lease vigente na loja A' "$(sql "select count(*) from public.enriquecimento_tarefas where loja_id='$A' and status='reivindicada' and lease_ate>clock_timestamp()")" 1
[[ "$(cat "$tmp/executor-outra-loja")" == *'"ok": true'* ]]
afirma 'META executor: outra loja possui lease independente' "$(sql "select count(*) from public.enriquecimento_tarefas where id='$V' and status='reivindicada' and lease_por='$D3' and tentativas=1")" 1
# Expirar apenas a vencedora na fixture, sem deletar histórico antes da prova.
vencedora=$(sql "select id from public.enriquecimento_tarefas where id in ('$T','$W') and status='reivindicada'")
sql "update public.enriquecimento_tarefas set lease_ate=clock_timestamp()-interval '1 second' where id='$vencedora'" >/dev/null
if [[ "$vencedora" == "$T" ]]; then
 r=$(claim "$A" "$D2" "$W" "$R" 'META-EXECUTOR-578')
else
 r=$(claim "$A" "$D1" "$T" "$P" 'TESTE-549/')
fi
[[ "$r" == *'"ok": true'* ]]
afirma 'META executor: outra credencial assume após expiração' "$(sql "select count(*) from public.enriquecimento_tarefas where id in ('$T','$W') and status='reivindicada' and lease_ate>clock_timestamp()")" 1
afirma 'META executor: tentativas individuais preservadas' "$(sql "select sum(tentativas) from public.enriquecimento_tarefas where id in ('$T','$W')")" 2
# Desmontagem exclusivamente das fixtures novas; testes legados continuam intactos.
sql "delete from public.enriquecimento_tarefas where id='$W'; delete from public.produtos where id='$R'; update public.enriquecimento_tarefas set mcp_agente_autorizado='$D2' where id='$V'; delete from public.loja_mcp_chaves where id='${D3#mcp:}'; delete from public.usuarios_loja where loja_id='$B' and user_id='$U'" >/dev/null
reset

# 3 e 4: isolamento e identidade; não consome outro item.
recusa "$A" "$D1" "$V" "$Q" 'TESTE-549/'
recusa "$A" "$D1" "$T" "$Q" 'TESTE-549/'
recusa "$A" "$D1" "$T" "$P" 'TESTE-549'
afirma 'isolamento e identidade não alteram fila' "$(sql "select sum(tentativas) from public.enriquecimento_tarefas where id in ('$T','$V')")" 0

# 5: pausa ainda não confirmada segura a reserva concorrente até commit.
# A conexão escritora mantém ROW EXCLUSIVE enquanto a reserva espera SHARE.
psql -XqAt -v ON_ERROR_STOP=1 -c "begin; insert into public.produto_automacao(loja_id,produto_id,pausado) values ('$A','$P',true); select pg_sleep(2); commit;" > "$tmp/w" & w=$!
# Confirma que a escritora adquiriu lock antes de iniciar a reserva.
for i in $(seq 1 100); do
  [[ "$(sql "select count(*) from pg_locks where relation='public.produto_automacao'::regclass and mode='RowExclusiveLock' and granted")" != 0 ]] && break
  sleep 0.02
done
[[ "$(sql "select count(*) from pg_locks where relation='public.produto_automacao'::regclass and mode='RowExclusiveLock' and granted")" != 0 ]]
recusa "$A" "$D1" "$T" "$P" 'TESTE-549/'
wait "$w"
sql "delete from public.produto_automacao where loja_id='$A' and produto_id='$P'; insert into public.produto_travas(loja_id,produto_id,estado) values ('$A','$P','bloqueado')" >/dev/null
recusa "$A" "$D1" "$T" "$P" 'TESTE-549/'
sql "delete from public.produto_travas where loja_id='$A' and produto_id='$P'" >/dev/null
afirma 'pausa e trava não consomem tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 0

# 6: tipo integrado não representa clique persistente.
sql "update public.enriquecimento_tarefas set tipo='bomba-oleo' where id='$T'" >/dev/null
recusa "$A" "$D1" "$T" "$P" 'TESTE-549/'
sql "update public.enriquecimento_tarefas set tipo='mcp:cadastro' where id='$T'" >/dev/null
afirma 'sem autorização não reserva' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 0

# 7: permissão SQL insuficiente, inclusive authenticated e anon.
for role in authenticated anon; do
 if psql -XqAt -v ON_ERROR_STOP=1 -c "set role $role" -c "select public.mcp_reservar_tarefa_individual('$A','$D1','$T','$P','TESTE-549/')" > "$tmp/denied" 2>&1; then echo "FALHOU: $role executou RPC"; exit 1; fi
 grep -qi 'permission denied' "$tmp/denied"
done
echo 'ok: acesso direto sem service_role negado'

# 8: lease vencida, terceira tentativa e limite absoluto.
recusa "$A" "$D2" "$T" "$P" 'TESTE-549/'
# Só o lojista pode escolher outro agente; a fixture representa um novo consentimento explícito.
sql "update public.enriquecimento_tarefas set mcp_agente_autorizado='$D2' where id='$T'" >/dev/null
sql "update public.enriquecimento_tarefas set status='reivindicada',tentativas=2,lease_por='$D1',lease_ate=now()-interval '1 minute' where id='$T'" >/dev/null
r=$(claim "$A" "$D2" "$T" "$P" 'TESTE-549/')
[[ "$r" == *'"ok": true'* ]]
afirma 'retomada autorizada terceira tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 3
sql "update public.enriquecimento_tarefas set lease_ate=now()-interval '1 minute' where id='$T'" >/dev/null
recusa "$A" "$D2" "$T" "$P" 'TESTE-549/'
afirma 'quarta tentativa proibida' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 3
reset
sql "update public.enriquecimento_tarefas set mcp_agente_autorizado='$D1' where id='$T'" >/dev/null
# 9: proposta recente avulsa não é evidência; só a credencial/tentativa vigentes.
concluir(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_concluir_reserva('$A','$1','$T',$2,'$3')"; }
propor(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_propor_reserva('$A','$1','$T',$2,'codigo_propor',jsonb_build_object('p_loja','$A','p_produto','$P','p_tipo','oem','p_valor','TESTE549-OEM','p_fonte','catálogo sintético','p_confianca',0.8))"; }
erro_json(){ [[ "$1" == *'"erro"'* ]] || { echo "FALHOU: esperava recusa: $1"; exit 1; }; }
ok_json(){ [[ "$1" == *'"ok": true'* ]] || { echo "FALHOU: esperava sucesso: $1"; exit 1; }; }
# META: nenhuma proposta MCP avulsa, mesmo com SKU/UUID existentes.
avulsa=$(psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_propor_reserva('$A','$D1',null,null,'codigo_propor',jsonb_build_object('p_loja','$A','p_produto','$P','p_tipo','oem','p_valor','META-AVULSA','p_fonte','fixture','p_confianca',0.4))")
erro_json "$avulsa"
afirma 'META: avulsa MCP não persistiu' "$(sql "select count(*) from public.produto_codigos where produto_id='$P' and valor='META-AVULSA'")" 0
ok_json "$(claim "$A" "$D1" "$T" "$P" 'TESTE-549/')"
sql "select public.enriquecimento_propor('$A','$P','peso_kg','1'::jsonb,'documento avulso',0.8)" >/dev/null
erro_json "$(concluir "$D1" 1 propostas)"
erro_json "$(propor "$D2" 1)"
erro_json "$(propor "$D1" 2)"
snapshot_errado=$(psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_propor_reserva('$A','$D1','$T',1,'codigo_propor',jsonb_build_object('p_loja','$A','p_produto','$P','p_bling_id','DIVERGENTE','p_sku','TESTE-549/','p_tipo','oem','p_valor','META-SNAPSHOT-ERRADO','p_fonte','fixture','p_confianca',0.4))")
erro_json "$snapshot_errado"
afirma 'META: snapshot divergente não persistiu' "$(sql "select count(*) from public.produto_codigos where produto_id='$P' and valor='META-SNAPSHOT-ERRADO'")" 0
sql "update public.produtos set sku='TESTE-549-MUDOU' where id='$P'" >/dev/null
erro_json "$(propor "$D1" 1)"
sql "update public.produtos set sku='TESTE-549/' where id='$P'" >/dev/null
ok_json "$(propor "$D1" 1)"
erro_json "$(propor "$D1" 1)"
afirma 'proposta vinculada à tentativa' "$(sql "select count(*) from public.produto_codigos where produto_id='$P' and mcp_tarefa_id='$T' and mcp_tentativa=1 and mcp_agente='$D1'")" 1
erro_json "$(concluir "$D2" 1 propostas)"
ok_json "$(concluir "$D1" 1 propostas)"
afirma 'conclusão com evidência real' "$(sql "select status from public.enriquecimento_tarefas where id='$T'")" concluida
reset

# META Fase 6: contexto usa a mesma reserva, não reivindica, não renova, não aprova.
contexto(){ psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.meta_contexto_reserva('$1','$2','$3','$4','$5',$6)"; }
ok_json "$(claim "$A" "$D1" "$T" "$P" 'TESTE-549/')"
prazo_meta=$(sql "select lease_ate from public.enriquecimento_tarefas where id='$T'")
ctx=$(contexto "$A" "$D1" "$T" "$P" 'TESTE-549/' 1)
ok_json "$ctx"
[[ "$ctx" == *'"escrita_liberada": false'* && "$ctx" == *'"publicacao_liberada": false'* && "$ctx" == *'"aplicacoes_br": 0'* ]]
erro_json "$(contexto "$A" "$D2" "$T" "$P" 'TESTE-549/' 1)"
erro_json "$(contexto "$A" "$D1" "$T" "$P" 'TESTE-549/' 2)"
erro_json "$(contexto "$B" "$D1" "$T" "$P" 'TESTE-549/' 1)"
erro_json "$(contexto "$A" "$D1" "$T" "$Q" 'TESTE-549/' 1)"
erro_json "$(contexto "$A" "$D1" "$T" "$P" 'TESTE-549' 1)"
afirma 'META contexto mantém tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 1
afirma 'META contexto mantém prazo' "$(sql "select lease_ate from public.enriquecimento_tarefas where id='$T'")" "$prazo_meta"
sql "insert into public.produto_automacao(produto_id,loja_id,pausado) values ('$P','$A',true)" >/dev/null
erro_json "$(contexto "$A" "$D1" "$T" "$P" 'TESTE-549/' 1)"
sql "delete from public.produto_automacao where produto_id='$P' and loja_id='$A'; update public.enriquecimento_tarefas set lease_ate=now()-interval '1 minute' where id='$T'" >/dev/null
erro_json "$(contexto "$A" "$D1" "$T" "$P" 'TESTE-549/' 1)"
reset
echo 'ok: META contexto privado, tentativa, identidade, pausa e prazo'

# 10: recuperação administrativa não permite roubar reserva ativa nem outra loja.
encerrar(){ psql -XqAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claims',jsonb_build_object('sub','$U','role','authenticated')::text,false); select public.mcp_encerrar_tarefa('$1','$2','$3');" | tail -1; }
ok_json "$(claim "$A" "$D1" "$T" "$P" 'TESTE-549/')"
erro_json "$(encerrar "$A" "$T" "$P")"
erro_json "$(encerrar "$A" "$V" "$Q")"
sql "update public.enriquecimento_tarefas set lease_ate=now()-interval '1 minute' where id='$T'" >/dev/null
ok_json "$(encerrar "$A" "$T" "$P")"
afirma 'recuperação preserva vínculo antigo' "$(sql "select status||':'||mcp_agente_autorizado from public.enriquecimento_tarefas where id='$T'")" "falhou:$D1"
reset
# META: uma proposta de aplicação já possui reserva, mas concorre com
# uma pausa ainda não confirmada. Não basta testar a aquisição inicial.
# O escritor mantém RowExclusiveLock, e a proposta deve aguardar o commit
# da pausa antes de decidir. Ambas as sessões são PostgreSQL reais.
ok_json "$(claim "$A" "$D1" "$T" "$P" 'TESTE-549/')"
prazo_corrida=$(sql "select lease_ate from public.enriquecimento_tarefas where id='$T'")
PGAPPNAME=meta_pausa_escritora psql -XqAt -v ON_ERROR_STOP=1 -c "begin; insert into public.produto_automacao(loja_id,produto_id,pausado) values ('$A','$P',true); select pg_sleep(1.5); commit;" > "$tmp/pausa-escritora" & w=$!
for i in $(seq 1 60); do
 [[ "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta_pausa_escritora' and l.relation='public.produto_automacao'::regclass and l.mode='RowExclusiveLock' and l.granted")" == 1 ]] && break
 sleep 0.02
done
afirma 'META pausa concorrente adquiriu lock' "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta_pausa_escritora' and l.relation='public.produto_automacao'::regclass and l.mode='RowExclusiveLock' and l.granted")" 1
PGAPPNAME=meta_aplicacao_proposta psql -XqAt -v ON_ERROR_STOP=1 -c 'set role service_role' -c "select public.mcp_propor_reserva('$A','$D1','$T',1,'aplicacao_propor',jsonb_build_object('p_loja','$A','p_produto','$P','p_bling_id','54901','p_sku','TESTE-549/','p_modelo','META-CONCORRENCIA','p_motorizacao','Motor fixture','p_ano_inicial',2014,'p_ano_final',2016,'p_fonte','Documento sintético','p_confianca',0.4))" > "$tmp/aplicacao-proposta" & ap=$!
esperou=0
for i in $(seq 1 60); do
 if [[ "$(sql "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='meta_aplicacao_proposta' and l.relation='public.produto_automacao'::regclass and l.mode='ShareLock' and not l.granted")" == 1 ]]; then esperou=1; break; fi
 sleep 0.02
done
wait "$w"; wait "$ap"
afirma 'META proposta aguardou lock da pausa' "$esperou" 1
erro_json "$(cat "$tmp/aplicacao-proposta")"
[[ "$(cat "$tmp/aplicacao-proposta")" == *'pausado ou travado'* ]]
afirma 'META aplicação concorrente não persistiu' "$(sql "select count(*) from public.produto_aplicacoes where loja_id='$A' and produto_id='$P' and modelo='META-CONCORRENCIA'")" 0
afirma 'META pausa concorrente preserva tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 1
afirma 'META pausa concorrente preserva prazo' "$(sql "select lease_ate from public.enriquecimento_tarefas where id='$T'")" "$prazo_corrida"
sql "delete from public.produto_automacao where loja_id='$A' and produto_id='$P'" >/dev/null
reset

# Revogação concorrente: a transação de revogação segura a linha antes da reserva.
psql -XqAt -v ON_ERROR_STOP=1 -c "begin; update public.loja_mcp_chaves set revogada_em=now() where id='${D1#mcp:}'; select pg_sleep(2); commit;" > "$tmp/w" & w=$!
for i in $(seq 1 100); do
 [[ "$(sql "select count(*) from pg_locks where relation='public.loja_mcp_chaves'::regclass and mode='RowExclusiveLock' and granted")" != 0 ]] && break
 sleep 0.02
done
[[ "$(sql "select count(*) from pg_locks where relation='public.loja_mcp_chaves'::regclass and mode='RowExclusiveLock' and granted")" != 0 ]]
recusa "$A" "$D1" "$T" "$P" 'TESTE-549/'
wait "$w"
afirma 'chave revogada durante reserva não consome tentativa' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 0
sql "update public.enriquecimento_tarefas set mcp_agente_autorizado='$D2' where id='$T'; update public.pair_sessoes set revogado_em=now() where id='${D2#oauth:}'" >/dev/null
recusa "$A" "$D2" "$T" "$P" 'TESTE-549/'
afirma 'sessão OAuth revogada não reserva' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 0
sql "update public.enriquecimento_tarefas set mcp_agente_autorizado=null,mcp_autorizado_por=null,mcp_autorizado_em=null where id='$T'" >/dev/null
recusa "$A" "$D2" "$T" "$P" 'TESTE-549/'
afirma 'tarefa legada sem vínculo não reserva' "$(sql "select tentativas from public.enriquecimento_tarefas where id='$T'")" 0
echo 'Cenários de reserva, isolamento exclusivo e revogação executados.'

# META #578: DOWN/UP da própria RPC, sem alterar histórico, privilégios ou dados.
# Executar apenas após os testes de concorrência, com as fixtures e CI guardados acima.
(
 cd "$(dirname "$0")/../.."
 down=docs/conector-ia/mcp-executor-unico-578-REVERSAO.sql
 up=supabase/migrations/20261205113513_mcp_executor_unico.sql
 assinatura='public.mcp_reservar_tarefa_individual(uuid,text,uuid,uuid,text,integer,boolean)'
 definicao(){ sql "select md5(pg_get_functiondef('$assinatura'::regprocedure))"; }
 acl(){ sql "select coalesce(proacl::text,'NULL') from pg_proc where oid='$assinatura'::regprocedure"; }
 snapshot(){ sql "select md5(coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,'[]')) from public.enriquecimento_tarefas t"; }
 antes_def=$(definicao); antes_acl=$(acl); antes_fila=$(snapshot)
 psql -Xq -v ON_ERROR_STOP=1 -f "$down"
 afirma 'META executor DOWN: restaura serialização por credencial' "$(sql "select (position('mcp_executor_loja:' in prosrc)=0 and position('Credencial possui outra reserva vigente.' in prosrc)>0)::text from pg_proc where oid='$assinatura'::regprocedure")" true
 afirma 'META executor DOWN: preserva todas as linhas da fila' "$(snapshot)" "$antes_fila"
 afirma 'META executor DOWN: preserva ACL' "$(acl)" "$antes_acl"
 psql -Xq -v ON_ERROR_STOP=1 -f "$up"
 afirma 'META executor UP: restaura definição exata' "$(definicao)" "$antes_def"
 afirma 'META executor UP: preserva todas as linhas da fila' "$(snapshot)" "$antes_fila"
 afirma 'META executor UP: preserva ACL' "$(acl)" "$antes_acl"
)

# Contrato puro de escopo #555/#581. Carrega a minuta só nesta transação;
# não ativa concessões, não altera privilégios e não deixa a função instalada.
(
 cd "$(dirname "$0")/../.."
 psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
begin;
\i docs/conector-ia/porteiro-concessoes/ESCOPO_META_581.sql
do $escopos$
declare c record; obtido text; n int:=0;
begin
 for c in select * from (values
  ('enriquecimento_propor','{"p_campo":"peso_kg"}'::jsonb,'campo:peso_kg'),
  ('enriquecimento_propor','{"p_campo":"descricao_curta"}','campo:descricao_curta'),
  ('enriquecimento_propor','{"p_campo":"espec:codigo_motor"}','bula:especificacoes'),
  ('enriquecimento_propor','{"p_campo":"espec:valvulas"}','bula:especificacoes'),
  ('enriquecimento_propor','{"p_campo":"espec:norma_euro"}','bula:especificacoes'),
  ('codigo_propor','{"p_tipo":"oem"}','codigo:oem'),
  ('codigo_propor','{"p_tipo":"fabricante"}','codigo:fabricante'),
  ('codigo_propor','{"p_tipo":"similar"}','codigo:cruzado'),
  ('codigo_propor','{"p_tipo":"substituto"}','codigo:cruzado'),
  ('aplicacao_propor','{}','aplicacao:individual'),
  ('imagem_propor','{}','imagem:url'),
  ('bula_propor','{}','bula:rascunho'),
  ('midia_privada_propor','{"p_finalidade":"foto_produto"}','midia:foto'),
  ('midia_privada_propor','{"p_finalidade":"banner","p_modo":"institucional"}','midia:banner'),
  ('midia_privada_propor','{"p_finalidade":"banner","p_modo":"por_veiculo","p_aplicacao_id":"fixture"}','midia:banner'),
  ('enriquecimento_propor','{"p_campo":"preco"}',null),
  ('enriquecimento_propor','{"p_campo":"estoque"}',null),
  ('enriquecimento_propor','{"p_campo":"custo"}',null),
  ('enriquecimento_propor','{"p_campo":"fornecedor"}',null),
  ('enriquecimento_propor','{"p_campo":"ncm_sugerido"}',null),
  ('enriquecimento_propor','{"p_campo":"espec:preco"}',null),
  ('enriquecimento_propor','{"p_campo":"seo_titulo"}',null),
  ('enriquecimento_propor','{"p_campo":"Peso_kg"}',null),
  ('codigo_propor','{"p_tipo":"desconhecido"}',null),
  ('midia_privada_propor','{"p_finalidade":"foto_produto","p_modo":"institucional"}',null),
  ('midia_privada_propor','{"p_finalidade":"banner","p_modo":"por_veiculo"}',null),
  ('midia_privada_propor','{"p_finalidade":"banner","p_modo":"institucional","p_aplicacao_id":"fixture"}',null),
  ('midia_privada_propor','{"p_finalidade":"publicar"}',null),
  ('publicar_produto','{}',null),
  ('imagem_propor','null',null),
  ('imagem_propor','[]',null),
  ('enriquecimento_propor','{}',null)
 ) as v(operacao,args,esperado) loop
  obtido:=private.mcp_concessao_campo(c.operacao,c.args);
  if obtido is distinct from c.esperado then
   raise exception 'Escopo divergente: operação %, esperado %, obtido %',c.operacao,c.esperado,obtido;
  end if;
  n:=n+1;
 end loop;
 raise notice 'META escopos: % classificações positivas e negativas conferidas; não prova concessão operacional',n;
end $escopos$;
rollback;
SQL
 afirma 'META escopos: minuta não instalada' "$(sql "select (to_regprocedure('private.mcp_concessao_campo(text,jsonb)') is null)::text")" true
)
