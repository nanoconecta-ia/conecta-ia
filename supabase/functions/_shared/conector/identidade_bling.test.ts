import assert from "node:assert/strict";
import { test } from "node:test";
import { auditarIdentidadeBling, identidadeAtivaParaPesquisa } from "./identidade_bling.ts";
import { HANDLERS } from "./handlers.ts";
import type { PortaBling } from "./porta_bling.ts";

const sku = "CI-TESTE";
const gtin = "7890000000000";
const antigo = { id: 101, codigo: sku, nome: "Peça", situacao: "E", gtin };
const excluido = { id: 102, codigo: sku, nome: "Peça", situacao: "E", gtin: "" };
const ativo = { id: 103, codigo: sku, nome: "Peça", situacao: "A", gtin: "" };
const outro = { id: 104, codigo: "OUTRO", nome: "Peça", situacao: "A", gtin };
function porta(rows = [antigo, excluido, ativo], porGtin = [outro], falhaId?: string) {
  const detalhes = [...rows, ...porGtin];
  const bling: PortaBling = {
    simulado: true, escritaLigada: false,
    async chamar() { throw new Error("Auditoria não pode escrever"); },
    async ler(f, args) {
      if (f === "bling.produtos.consultar") return { status: 200, corpo: { data: args.criterio===undefined?rows:rows.filter(p=>p.situacao===({2:"A",3:"I",4:"E"} as Record<number,string>)[Number(args.criterio)]) } };
      if (f === "bling.produtos.consultar_ativos") return { status: 200, corpo: { data: porGtin } };
      if (f === "bling.produtos.confirmar" && args.id !== falhaId) return { status: 200, corpo: { data: detalhes.find(p => String(p.id) === args.id) } };
      return { status: 503 };
    },
  };
  return bling;
}
const dados = (id: string) => ({ produtoPorSku: async () => ({ id: "local", bling_id: id, sku, nome: "Peça", publicado: false }) });
test("auditoria reúne históricos excluídos e outro ativo pelo GTIN; não escolhe mestre", async () => {
  const r = await auditarIdentidadeBling(porta(), dados("101"), sku);
  assert.ok("candidatos" in r);
  if (!("candidatos" in r) || !r.candidatos) throw new Error("Sem candidatos");
  assert.deepEqual(r.candidatos.map(p => p.id), ["103", "101", "102", "104"]);
  assert.equal(r.espelho_bling_id, "101");
  assert.ok(r.bloqueios?.some(b => b.includes("Espelho")));
  assert.equal(r.escrita_liberada, false);
});
test("um único ativo com espelho correto continua em modo somente leitura", async () => {
  const p = { ...ativo, gtin };
  const r = await auditarIdentidadeBling(porta([p], [p]), dados("103"), sku);
  assert.deepEqual("bloqueios" in r ? r.bloqueios : null, []);
  assert.equal(r.escrita_liberada, false);
});
test("resposta truncada ou detalhe indisponível não libera decisão", async () => {
  for (const p of [porta(Array(100).fill(ativo)), porta(undefined, undefined, "101")]) {
    const r = await auditarIdentidadeBling(p, dados("103"), sku);
    assert.ok("erro" in r);
    assert.equal(r.escrita_liberada, false);
  }
});
test("consulta tradicional ainda bloqueia SKU ambíguo", async () => {
  const c = { bling: porta(), dados: dados("101") } as any;
  const r = await HANDLERS["bling.produtos.consultar"]({ sku }, c) as any;
  assert.match(r.erro, /Mais de um produto/);
  const audit = await HANDLERS["bling.produtos.consultar"]({ sku, auditar_identidade: true }, c) as any;
  assert.equal(audit.candidatos.length, 4);
  assert.equal(audit.escrita_liberada, false);
});

test("histórico excluído e GTIN ausente: único ativo pode pesquisar com alerta, nunca escrever",async()=>{
 const r=await auditarIdentidadeBling(porta([excluido,ativo],[]),dados("103"),sku);
 const p=identidadeAtivaParaPesquisa(r,"103");assert.equal(p.ok,true);assert.match(p.aviso_historico_bling??"",/histórico/);assert.match(p.aviso_historico_bling??"",/GTIN/);assert.equal(r.escrita_liberada,false);
});
test("dois ativos ou espelho divergente nunca liberam pesquisa",async()=>{
 const r=await auditarIdentidadeBling(porta([ativo,{...ativo,id:105}],[]),dados("103"),sku);assert.equal(identidadeAtivaParaPesquisa(r,"103").ok,false);
 const s=await auditarIdentidadeBling(porta([ativo],[]),dados("102"),sku);assert.equal(identidadeAtivaParaPesquisa(s,"103").ok,false);
});
