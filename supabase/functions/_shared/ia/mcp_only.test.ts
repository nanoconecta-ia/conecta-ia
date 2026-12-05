import { test } from "node:test";
import assert from "node:assert/strict";
import { modoMcpOnly } from "./tipos.ts";
import { conversar } from "./claude.ts";
import { ADAPTADORES } from "./adaptadores.ts";
import { ADAPTADORES_STREAM } from "./adaptadores_stream.ts";
import { atenderChat } from "../assistente/chat.ts";

test("MCP_ONLY opt-in; configuração inválida falha fechada", () => {
  for (const v of ["1", "true", "", "invalido"]) assert.equal(modoMcpOnly(() => v), true);
  for (const v of [undefined, "0"]) assert.equal(modoMcpOnly(() => v), false);
});
test("MCP_ONLY bloqueia laço, adaptadores diretos e streaming, sem fetch ou cota", async () => {
  const anterior = process.env.NANO_MCP_ONLY;
  process.env.NANO_MCP_ONLY = "1";
  let chamadas = 0;
  const f = (async () => { chamadas++; throw Error("rede proibida"); }) as typeof fetch;
  const op = { chave: "sintetica", modelo: "modelo-sintetico", sistema: "", ferramentas: [], maxTokens: 16, baseUrl: "https://example.com/v1", fetch: f };
  const msgs = [{ role: "user" as const, content: "ping" }];
  const negar = (e: any) => e.status === 403 && /MCP_ONLY/.test(e.message);
  try {
    await assert.rejects(() => conversar({ ...op, mensagens: msgs, executar: async () => { chamadas++; }, antesDoPasso: async () => { chamadas++; } }), negar);
    for (const a of Object.values(ADAPTADORES)) await assert.rejects(() => a(op, msgs), negar);
    for (const a of Object.values(ADAPTADORES_STREAM)) await assert.rejects(() => a(op, msgs, () => { chamadas++; }), negar);
    assert.equal(chamadas, 0);
  } finally { if (anterior === undefined) delete process.env.NANO_MCP_ONLY; else process.env.NANO_MCP_ONLY = anterior; }
});
test("chat MCP_ONLY recusa inferência e QR antes de ler banco ou fallback", async () => {
  const proibido = new Proxy({}, { get() { throw Error("banco não deve ser consultado"); } });
  for (const acao of ["chat_perguntar", "chat_qr_perguntar"]) {
    const r = await atenderChat({ acao, provedor: "openai", consentimento_ia: true, consentimento_fallback_free: true, stream: true }, { usuario: proibido, admin: proibido, loja: { id: "teste", nome: "Teste" }, userId: "teste", get: n => n === "NANO_MCP_ONLY" ? "1" : undefined });
    assert.equal(r.status, 403);
    assert.deepEqual(r.corpo, { erro: "MCP_ONLY: utilize a fila MCP autorizada.", codigo: "mcp_only" });
  }
});
