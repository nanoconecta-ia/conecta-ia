// Conecta.IA — gateway MCP/API para agentes externos (verify_jwt = false; autenticação própria por sessão do Conecta Pair).
// POST JSON-RPC 2.0 com "Authorization: Bearer <token da sessão>". Nenhuma credencial do Supabase ou do Bling chega ao agente.
// A lógica fica em ../_shared/pair/gateway.ts (testada sem rede); aqui só se liga o Supabase.
import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { tratar, type Sessao } from "../_shared/pair/gateway.ts";
import { dadosSupabase } from "../_shared/pair/gateway_dados.ts";
import { chaveiroPlataforma, segredoEstado } from "../_shared/plataforma.ts";
import { configuracaoPair } from "../_shared/pair/implantacao.ts";
import { tratarOAuth, desafioOAuth } from "../_shared/pair/oauth.ts";
import { tratarDispositivo } from "../_shared/exec_local/rotas_dispositivo.ts";
import { urlsMcp } from "../_shared/pair/urls_homologacao.ts";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Expose-Headers": "WWW-Authenticate", "Cache-Control": "no-store" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const modo = Deno.env.get("NANO_MCP_ONLY");
  const exclusivo = modo !== undefined && modo !== "0";
  const negarLegado = () => new Response("MCP_ONLY: utilize conector-mcp com OAuth.", { status: 403, headers: CORS });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || undefined;
  try {
    // Rotas do AGENTE Windows (só ele chama): puxar tarefa e devolver resultado. Auth = sessão do Conecta Pair, conferida no banco a cada chamada.
    const rota = /\/dispositivo\/(proximo|resultado)$/.exec(new URL(req.url).pathname);
    if (rota && exclusivo) return negarLegado();
    if (rota) {
      const rd = await tratarDispositivo({ metodo: req.method, caminho: `/dispositivo/${rota[1]}`, authorization: req.headers.get("Authorization"), corpo: await req.text(), ip }, {
        async rpc(fn, args) { const { data, error } = await admin.rpc(fn, args); if (error) throw new Error(fn); return data; },
        limite: async (chave, max, janela) => (await admin.rpc("limite_chamada", { p_chave: chave, p_max: max, p_janela_s: janela })).data === true,
      });
      return new Response(rd.corpo === undefined ? null : JSON.stringify(rd.corpo), { status: rd.status, headers: { ...CORS, "Content-Type": "application/json" } });
    }
    const get = (k: string) => Deno.env.get(k);
    const config = configuracaoPair(get);
    const { baseURL, urlRecurso, appURL } = urlsMcp(get, config.appUrl);
    const oauth = await tratarOAuth(req, {
      baseURL, recursoMcp: urlRecurso, appURL, segredo: () => segredoEstado(admin, get),
      rpc: (fn, p) => admin.rpc(fn, p),
      limite: async (chave, max, janela) => (await admin.rpc("limite_chamada", {p_chave:chave,p_max:max,p_janela_s:janela})).data === true,
    });
    if (oauth) return oauth;
    if (exclusivo) return negarLegado();
    const chaveCifra = await chaveiroPlataforma(admin, (k) => Deno.env.get(k));
    const { ambiente } = configuracaoPair((k) => Deno.env.get(k));
    const r = await tratar(
      { metodo: req.method, authorization: req.headers.get("Authorization"), corpo: await req.text(), ip },
      {
        async validar(hash, salHash) { const { data } = await admin.rpc("pair_validar", { p_token_hash: hash, p_sal_hash: salHash }); return (data as Sessao | null) ?? null; },
        limite: async (chave, max, janelaS) => (await admin.rpc("limite_chamada", { p_chave: chave, p_max: max, p_janela_s: janelaS })).data === true,
        async auditar(e) {
          const { error } = await admin.from("auditoria").insert({
            loja_id: e.loja_id, user_id: e.usuario_id, acao: `gateway.${e.resultado}`, tabela: "pair_sessoes",
            depois: { ferramenta: e.ferramenta, sessao_id: e.sessao_id, dispositivo_id: e.dispositivo_id, argumentos: e.chaves_argumentos, detalhe: e.detalhe ?? null },
          });
          if (error) throw new Error("Falha na auditoria."); // bloqueia entrega; sem dados do pedido no log
        },
        dados: dadosSupabase(admin as never, undefined, chaveCifra ? {
          cfg: { chaveCifra }, ambiente: ambiente === "real" || ambiente === "sintetico" ? ambiente : "nao_validado",
        } : undefined),
      },
    );
    if (r.status === 202) return new Response(null, { status: 202, headers: CORS });
    return new Response(JSON.stringify(r.corpo ?? {}), { status: r.status, headers: { ...CORS, "Content-Type": "application/json", ...(r.headers ?? {}), ...(r.status === 401 ? {"WWW-Authenticate":desafioOAuth(baseURL)} : {}) } });
  } catch {
    return new Response(JSON.stringify({ erro: "Gateway temporariamente indisponível." }), { status: 503, headers: { ...CORS, "Content-Type": "application/json" } });
  }
});
