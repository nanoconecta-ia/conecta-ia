import { test } from "node:test";
import assert from "node:assert/strict";
import { escolherVisual } from "./imagemOuIlustracao.ts";

test("escolhe imagem real quando produto tem URL", () => {
  const v = escolherVisual({ nome: "Virabrequim HR D4CB", imagem: "https://exemplo/foto.jpg" });
  assert.equal(v.fonte, "real");
  assert.equal(v.src, "https://exemplo/foto.jpg");
});

test("cai para ilustração MA quando não há imagem real", () => {
  const v = escolherVisual({ nome: "Virabrequim HR D4CB D4EB 16v Tringo" });
  assert.equal(v.fonte, "ilustrativa");
  assert.equal(v.iconeId, "componente.virabrequim");
});

test("reconhece componentes finos do cabeçote por termos em português", () => {
  const casos: [string, string][] = [
    ["Válvula de escape HR 16v", "componente.valvula-escape"],
    ["Guia de válvula D4CB", "componente.guia-valvula"],
    ["Retentor de admissão motor Hyundai", "componente.retentor-admissao"],
    ["Junta do cabeçote HR", "componente.junta-cabecote"],
    ["Coletor de escape D4EB", "componente.coletor-escape"],
    ["Bronzina de biela 0.25", "componente.bronzina"],
    ["Jet cooler kit 4 bicos", "componente.jet-cooler"],
    ["Pistão com anéis 0.50", "componente.pistao"],
    ["Cabeçote parcial sem válvulas", "componente.cabecote-parcial"],
    ["Comando de válvulas D4CB", "componente.comando"],
  ];
  for (const [nome, id] of casos) {
    const v = escolherVisual({ nome });
    assert.equal(v.fonte, "ilustrativa", nome);
    assert.equal(v.iconeId, id, nome);
  }
});

test("cai para sistemas quando não há componente específico", () => {
  assert.equal(escolherVisual({ nome: "Pastilha de freio dianteira" }).iconeId, "sistema.freios");
  assert.equal(escolherVisual({ nome: "Amortecedor dianteiro" }).iconeId, "sistema.suspensao");
  assert.equal(escolherVisual({ nome: "Filtro de óleo Hyundai" }).iconeId, "sistema.filtros");
});

test("retorna ausente quando não bate nenhuma palavra reconhecida", () => {
  const v = escolherVisual({ nome: "Item genérico desconhecido 9999" });
  assert.equal(v.fonte, "ausente");
  assert.equal(v.iconeId, undefined);
  assert.ok(v.rotulo);
});

test("nunca inventa URL: só devolve imagem real quando ela foi passada", () => {
  const v = escolherVisual({ nome: "Virabrequim", categoria: "motor" });
  assert.equal(v.fonte, "ilustrativa");
  assert.equal(v.src, undefined);
});
