"""Diagnóstico restrito de inicialização local. Nunca imprime linhas brutas ou credenciais."""
import pathlib
import re
import sys

if len(sys.argv) != 3 or sys.argv[2] not in ("infraestrutura", "migrations"):
    raise SystemExit("Uso: meta-stack-diagnostico.py <log-local> <fase>")
s = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8", errors="replace")
print("META stack: fase=" + sys.argv[2])
migrations = re.findall(r"(?:Applying migration|Running migration)\s+([0-9]{14}_[a-zA-Z0-9_-]+\.sql)", s)
print("Última migration anunciada: " + (migrations[-1] if migrations else "nenhuma identificada"))
codes = sorted(set(re.findall(r"SQLSTATE\s*[:=]?\s*([0-9A-Z]{5})\b", s)))
print("SQLSTATE: " + (", ".join(codes) if codes else "não identificado"))
categories = {
    "imagem/registry": r"manifest unknown|pull access denied|failed to pull|unauthorized: authentication required|toomanyrequests",
    "disco": r"no space left on device|disk quota exceeded",
    "rede": r"connection refused|connection reset|i/o timeout|TLS handshake timeout|network is unreachable",
    "saude": r"unhealthy|health check failed|healthcheck failed",
    "dependencia": r"depends on|dependency failed",
    "porta": r"port is already allocated|address already in use",
    "objeto SQL existente": r"already exists|duplicate key",
    "objeto SQL ausente": r"does not exist|undefined table|undefined function",
    "permissao SQL": r"permission denied|must be owner|insufficient privilege",
    "sintaxe SQL": r"syntax error",
}
hits = [k for k, v in categories.items() if re.search(v, s, re.I)]
print("Categorias encontradas: " + (", ".join(hits) if hits else "causa não classificada"))
for name in ("gotrue", "storage-api", "kong", "postgrest", "postgres", "realtime", "imgproxy", "mailpit", "studio", "edge-runtime", "logflare", "vector", "supavisor"):
    if re.search(r"(?im)^.*(?:" + re.escape(name) + r").*(?:unhealthy|health check failed|healthcheck failed|failed to start).*$", s):
        print("Serviço com falha de saúde: " + name)
print("Sem log bruto, tokens, URLs, valores SQL ou dados de usuários.")
