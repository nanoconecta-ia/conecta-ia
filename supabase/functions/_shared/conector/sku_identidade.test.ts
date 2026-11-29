import { test } from "node:test";
import assert from "node:assert/strict";
import { HANDLERS, type ContextoFerramenta } from "./handlers.ts";

const sku = "09224BREF";
const linha = (id: number, situacao: string, codigo = sku) => ({ id, codigo, situacao, nome: "Retentor", precoCusto: 12, fornecedor: { nome: "privado" } });
function contexto(data: unknown, status = 200): ContextoFerramenta {
  return { bling: { ler: async () => ({ status, corpo: { data } }) } } as unknown as ContextoFerramenta;
}
const consultar = async (data: unknown, status = 200) => await HANDLERS["bling.produtos.consultar"]({ sku }, contexto(data, status)) as any;

test("SKU com três excluídos: histórico, sem produto canônico e sem dados privados", async () => {
  const r = await consultar([linha(1, "E"), linha(2, "E"), linha(3, "E")]);
  assert.equal(r.estado_identidade, "somente_historico");
  assert.deepEqual(r.totais, { ativos: 0, inativos: 0, excluidos: 3, desconhecidos: 0 });
  assert.equal(r.sku, sku);
  assert.equal(r.produto, undefined);
  assert.equal(r.erro, undefined);
  assert.equal(r.bloqueia_alteracao_por_sku, true);
  assert.deepEqual(r.ocorrencias.map((p: any) => p.id), [1, 2, 3]);
  assert.equal(r.ocorrencias[0].precoCusto, undefined);
  assert.equal(r.ocorrencias[0].fornecedor, undefined);
});
test("ativo único é elegível para consulta; aproximações não confundem o SKU", async () => {
  const r = await consultar([linha(1, "A"), linha(2, "A", "9224BREF")]);
  assert.equal(r.estado_identidade, "ativo_unico");
  assert.equal(r.produto.id, 1);
  assert.equal(r.bloqueia_alteracao_por_sku, false);
});
test("ativo com histórico, duplicidade ativa, inativo e estado desconhecido não elegem cadastro", async () => {
  for (const [data, estado] of [
    [[linha(1, "A"), linha(2, "E")], "ativo_com_historico"],
    [[linha(1, "A"), linha(2, "A")], "duplicidade_ativa"],
    [[linha(1, "I")], "somente_historico"],
    [[linha(1, "?")], "situacao_desconhecida"],
    [[], "nao_encontrado"],
  ] as const) {
    const r = await consultar(data);
    assert.equal(r.estado_identidade, estado);
    assert.equal(r.produto?.situacao, estado === "somente_historico" ? "I" : undefined);
    assert.equal(r.bloqueia_alteracao_por_sku, true);
  }
});
test("falha do Bling, formato inesperado e paginação inconclusiva não viram inexistência", async () => {
  for (const r of [await consultar([], 503), await consultar(null), await consultar(Array.from({ length: 100 }, (_, i) => linha(i, "E")))]) {
    assert.equal(typeof r.erro, "string");
    assert.equal(r.estado_identidade, undefined);
  }
});
test("preparar atualização mantém bloqueio de múltiplas identidades e excluídos", async () => {
  for (const data of [[linha(1, "A"), linha(2, "E")], [linha(1, "E")]]) {
    const r = await HANDLERS["bling.produtos.preparar_atualizacao"]({ sku, campos: { nome: "Teste" } }, contexto(data)) as any;
    assert.equal(typeof r.erro, "string");
  }
});
