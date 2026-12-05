// URLs públicas de homologação não são o endereço interno do banco.
// Ativação integral e explícita, exclusivamente com stack local sintética.
const CHAVES = ["MCP_HOMOLOGACAO_URL", "MCP_HOMOLOGACAO_EMISSOR", "MCP_HOMOLOGACAO_PAINEL"] as const;
const CAMINHO_MCP = "/functions/v1/conector-mcp";
const CAMINHO_GATEWAY = "/functions/v1/conecta-gateway";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const erro = () => new Error("Configuração de URLs MCP de homologação inválida.");
function urlPublica(s: string | undefined, caminho?: string): URL {
  if (!s || s.length > 1024) throw erro();
  const u = new URL(s);
  if (u.href !== s || u.username || u.password || u.search || u.hash || /[%\\\\]/.test(u.pathname)) throw erro();
  if (u.protocol !== "https:" && !(u.protocol === "http:" && LOOPBACK.has(u.hostname))) throw erro();
  const h = u.hostname.toLowerCase();
  if (h === "mobisautopecas.com.br" || h.endsWith(".mobisautopecas.com.br") || h === "nanoconecta-ia.github.io" || h === "dsfzhsrudriqkumtlqwj.supabase.co") throw erro();
  if (caminho !== undefined ? u.pathname !== caminho : !/\/conecta\.html$/.test(u.pathname)) throw erro();
  return u;
}
function bancoLocal(s: string): boolean {
  try {
    const u = new URL(s);
    return (u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password && !u.search && !u.hash && u.pathname === "/" &&
      (LOOPBACK.has(u.hostname) || (u.protocol === "http:" && (u.hostname === "kong" || /^supabase_kong_[a-z0-9_-]+$/.test(u.hostname))));
  } catch { return false; }
}
export function urlsMcp(get: (n: string) => string | undefined, appPadrao?: string) {
  const banco = get("SUPABASE_URL");
  if (!banco) throw erro();
  const valores = CHAVES.map(get);
  if (valores.every(v => v === undefined)) {
    const base = banco.replace(/\/$/, "");
    return { urlRecurso: base + CAMINHO_MCP, baseURL: base + CAMINHO_GATEWAY, appURL: appPadrao ?? "", homologacao: false };
  }
  if (get("PAIR_AMBIENTE") !== "sintetico" || !bancoLocal(banco) || valores.some(v => !v)) throw erro();
  const recurso = urlPublica(valores[0], CAMINHO_MCP);
  const emissor = urlPublica(valores[1], CAMINHO_GATEWAY + "/oauth");
  const painel = urlPublica(valores[2]);
  return { urlRecurso: recurso.href, baseURL: emissor.href.slice(0, -6), appURL: painel.href, homologacao: true };
}
