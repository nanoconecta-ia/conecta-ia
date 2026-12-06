#!/usr/bin/env bash
# Prova de reversibilidade da identidade #576 em banco DESCARTÁVEL do CI.
# Não é plano de reversão de produção. Não renomeia nem exclui históricos
# para satisfazer o índice antigo. A limpeza é apenas de fixtures do teste.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${PGHOST:-}" == localhost && "${PGDATABASE:-}" == conecta_teste ]] || { echo "Banco descartável do CI obrigatório"; exit 1; }
cd "$(dirname "$0")/../.."
L=fa576000-0000-0000-0000-000000000001
O=fa576000-0000-0000-0000-000000000002
P=fa576100-0000-0000-0000-000000000001
Q=fa576100-0000-0000-0000-000000000002
H=fa576100-0000-0000-0000-000000000003
N=fa576100-0000-0000-0000-000000000004
SKU=META-REVERSAO-576
tmp=$(mktemp -d)
sql(){ psql -XqAt -v ON_ERROR_STOP=1 -c "$1"; }
cleanup(){ sql "delete from public.lojas where id in ('$L','$O')" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT
afirma(){ [[ "$2" == "$3" ]] || { echo "FALHOU META rollback: $1"; exit 1; }; echo "ok META rollback: $1"; }
estado(){ sql "select case when to_regclass('public.produtos_loja_sku_ativo_uk') is not null and to_regclass('public.produtos_loja_sku') is null then 'ativo' when to_regclass('public.produtos_loja_sku_ativo_uk') is null and to_regclass('public.produtos_loja_sku') is not null then 'legado' else 'divergente' end"; }
snapshot(){ sql "select md5(jsonb_agg(to_jsonb(p) order by p.id)::text) from public.produtos p where p.loja_id in ('$L','$O')"; }
up=supabase/migrations/20261205085825_bling_sync_sku_ativo_576.sql
down=docs/conector-ia/bling-sync-sku-576-REVERSAO.sql
afirma 'estado candidato inicial' "$(estado)" ativo
sql "insert into public.lojas(id,nome,slug) values ('$L','META rollback fixture','meta-rollback-576-a'),('$O','META rollback outra','meta-rollback-576-b');
insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque,publicado)
values ('$P','$L','57601','$SKU','Fixture ativa','A',17,2,false),('$Q','$O','57601','$SKU','Outra loja','A',19,3,false);" >/dev/null
antes=$(snapshot)
# O DOWN só é permitido quando o conjunto físico cabe no índice antigo.
psql -Xq -v ON_ERROR_STOP=1 -f "$down"
afirma 'DOWN restaura índice legado' "$(estado)" legado
afirma 'DOWN preserva todos os campos das fixtures' "$(snapshot)" "$antes"
psql -Xq -v ON_ERROR_STOP=1 -f "$up"
afirma 'UP reaplica índice ativo' "$(estado)" ativo
afirma 'UP preserva todos os campos das fixtures' "$(snapshot)" "$antes"
sql "insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,publicado) values ('$H','$L','57600','$SKU','Histórico fixture','E',false)" >/dev/null
com_historico=$(snapshot)
if psql -Xq -v ON_ERROR_STOP=1 -f "$down" > "$tmp/recusa" 2>&1; then
 echo 'FALHOU META rollback: DOWN aceitou histórico incompatível'; exit 1
fi
grep -q 'Histórico repetido: reversão bloqueada' "$tmp/recusa"
afirma 'DOWN incompatível preserva índice ativo' "$(estado)" ativo
afirma 'DOWN incompatível preserva histórico e ativo' "$(snapshot)" "$com_historico"
if sql "insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao) values ('$N','$L','57602',' meta-reversao-576 ','Ativo conflitante','A')" > "$tmp/duplicata" 2>&1; then
 echo 'FALHOU META rollback: segundo ativo aceito'; exit 1
fi
grep -q 'produtos_loja_sku_ativo_uk' "$tmp/duplicata"
afirma 'índice candidato continua rejeitando dois ativos' "$(snapshot)" "$com_historico"
echo 'META rollback #576: reversão compatível, reaplicação e recusa sem perda comprováveis; não equivale a rollback integral META.'
