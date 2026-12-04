import { test } from "node:test";
import assert from "node:assert/strict";
import { despachar, type ContextoDespacho } from "./despacho.ts";

const ID = "conecta.enriquecimento.reivindicar";
const entrada = {
  tarefa_id: "11111111-1111-4111-8111-111111111111",
  produto_id: "22222222-2222-4222-8222-222222222222",
  sku: "TESTE/",
};
function contexto(data: unknown, erroRpc = false, escopos: ContextoDespacho["escopos"] = ["propor"]) {
  const auditoria: Record<string, unknown>[] = [];
  const chamadas: Record<string, unknown>[] = [];
  const c: ContextoDespacho = {
    origem: "gateway_mcp", lojaId: "loja-teste", userId: "usuario-teste",
    pairSessaoId: "33333333-3333-4333-8333-333333333333", escopos,
    dados: {} as ContextoDespacho["dados"],
    admin: { rpc: async (fn: string, args: Record<string, unknown>) => {
      assert.equal(fn, "mcp_reservar_tarefa_individual");
      chamadas.push(args);
      return erroRpc ? {data: null, error: {message: "indisponivel"}} : {data, error: null};
    }} as unknown as ContextoDespacho["admin"],
    rpc: (async (fn: string, args: Record<string, unknown>) => {
      assert.equal(fn, "agente_chamada_registrar");
      auditoria.push(args);
      return {data: null, error: null};
    }) as ContextoDespacho["rpc"],
  };
  return {c, auditoria, chamadas};
}

test("reserva MCP rejeitada pelo Porteiro: negativa no retorno e auditoria", async () => {
  for (const erro of ["Tarefa específica não autorizada para MCP.", "Tarefa não autorizada para esta credencial.", "Produto pausado ou travado pelo Porteiro."]) {
    const {c, auditoria, chamadas} = contexto({erro});
    const r = await despachar(ID, entrada, c);
    assert.equal(r.ok, false);
    assert.equal(r.decisao, "negada");
    assert.equal(r.erro, erro);
    assert.equal(auditoria.length, 1);
    assert.equal(auditoria[0].p_decisao, "negada");
    assert.equal(auditoria[0].p_motivo, erro);
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].p_tarefa, entrada.tarefa_id);
    assert.equal(chamadas[0].p_produto, entrada.produto_id);
    assert.equal(chamadas[0].p_sku, entrada.sku);
    assert.equal(chamadas[0].p_dono, "oauth:" + c.pairSessaoId);
  }
});
test("reserva MCP autorizada mantém resultado e decisão permitida", async () => {
  const data = {ok: true, tarefa_id: entrada.tarefa_id, tentativa: 1};
  const {c, auditoria} = contexto(data);
  const r = await despachar(ID, entrada, c);
  assert.equal(r.ok, true);
  assert.equal(r.decisao, "permitida");
  assert.deepEqual(r.resultado, data);
  assert.equal(auditoria[0].p_decisao, "permitida");
});
test("escopo ausente impede chamada à RPC de reserva", async () => {
  const {c, chamadas, auditoria} = contexto({ok: true}, false, ["leitura"]);
  const r = await despachar(ID, entrada, c);
  assert.equal(r.ok, false);
  assert.equal(r.decisao, "negada");
  assert.match(r.erro ?? "", /escopo_insuficiente/);
  assert.equal(chamadas.length, 0);
  assert.equal(auditoria[0].p_decisao, "negada");
});
test("falha de infraestrutura não é reclassificada como negativa do Porteiro", async () => {
  const {c, auditoria} = contexto(null, true);
  const r = await despachar(ID, entrada, c);
  assert.equal(r.ok, false);
  assert.equal(r.decisao, "permitida");
  assert.match(r.erro ?? "", /Reserva individual não confirmada/);
  assert.equal(auditoria[0].p_decisao, "permitida");
});
