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
  assert.equal(escolherVisual({ nome: "Filtro de óleo Hyundai" }).iconeId, "sistema.filtros");
});

test("reconhece componentes finos de suspensão/direção, elétrica e embreagem", () => {
  const casos: [string, string][] = [
    // Suspensão/direção
    ["Amortecedor dianteiro", "componente.amortecedor"],
    ["Mola helicoidal traseira", "componente.mola-suspensao"],
    ["Bandeja dianteira", "componente.bandeja-suspensao"],
    ["Pivô de suspensão inferior", "componente.pivo-suspensao"],
    ["Terminal de direção", "componente.terminal-direcao"],
    ["Bieleta estabilizadora dianteira", "componente.bieleta-estabilizadora"],
    ["Barra estabilizadora", "componente.barra-estabilizadora"],
    ["Coxim do motor", "componente.coxim"],
    ["Rolamento do cubo da roda", "componente.rolamento-cubo"],
    // Elétrica
    ["Alternador 12V 90A", "componente.alternador"],
    ["Motor de arranque 24V HR", "componente.motor-arranque"],
    ["Bateria estacionária 100Ah", "componente.bateria"],
    ["Bobina de ignição individual", "componente.bobina-ignicao"],
    ["Sensor de rotação Hall", "componente.sensor"],
    ["Chicote elétrico painel", "componente.chicote"],
    // Embreagem/transmissão
    ["Kit de embreagem HR D4CB", "componente.kit-embreagem"],
    ["Disco de embreagem 240mm", "componente.disco-embreagem"],
    ["Platô de embreagem", "componente.plato-embreagem"],
    ["Rolamento de embreagem hidráulico", "componente.rolamento-embreagem"],
    ["Volante do motor bimassa", "componente.volante-motor"],
    ["Junta homocinética externa", "componente.homocinetica"],
    ["Semi-eixo dianteiro esquerdo", "componente.semi-eixo"],
    // Cilindros
    ["Cilindro mestre de freio", "componente.cilindro-mestre"],
    ["Cilindro auxiliar de embreagem", "componente.cilindro-auxiliar"],
    // Freios
    ["Pastilha de freio dianteira", "componente.pastilha-freio"],
    ["Disco de freio ventilado", "componente.disco-freio"],
    ["Pinça de freio direita", "componente.pinca-freio"],
    ["Tambor de freio traseiro", "componente.tambor-freio"],
    ["Flexível de freio dianteiro", "componente.flexivel-freio"],
    // Arrefecimento
    ["Radiador do motor HR", "componente.radiador-core"],
    ["Bomba d'água D4CB", "componente.bomba-dagua"],
    ["Válvula termostática 82C", "componente.valvula-termostatica"],
    ["Eletroventilador do radiador", "componente.ventoinha"],
    // Alimentação
    ["Bico injetor eletrônico", "componente.bico-injetor"],
    ["Bomba de combustível elétrica", "componente.bomba-combustivel"],
    ["Corpo de borboleta TBI", "componente.corpo-borboleta"],
  ];
  for (const [nome, id] of casos) {
    const v = escolherVisual({ nome });
    assert.equal(v.fonte, "ilustrativa", nome);
    assert.equal(v.iconeId, id, nome);
  }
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
