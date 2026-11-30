// Regressão dos ativos MA Display: valida arquivos reais sem importar imagens pelo Node.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { ICONES_MA } from "./maIcones.ts";

const source = readFileSync(new URL("./maIconesRealistas.ts", import.meta.url), "utf8");
const imports = new Map([...source.matchAll(/^import (\w+) from "(\.\.\/assets\/[^"]+)";$/gm)].map(m => [m[1], m[2]]));
const entries = [...source.matchAll(/^\s*"([^"]+)":\s*\{\s*arquivo:\s*(\w+),([^\n]+)\},$/gm)];
const bindings = new Map(entries.map(m => [m[1], { variable: m[2], metadata: m[3] }]));
const manifest = JSON.parse(readFileSync(new URL("../../../docs/conector-ia/ma-display-sistemas-motor-manifesto.json", import.meta.url), "utf8")) as { ativos: { id: string; arquivo: string; sha256: string; bytes: number }[] };

const manifestLote03 = JSON.parse(readFileSync(new URL("../../../docs/conector-ia/ma-display-lote-03-manifesto.json", import.meta.url), "utf8")) as typeof manifest;

const manifestLote04 = JSON.parse(readFileSync(new URL("../../../docs/conector-ia/ma-display-lote-04-manifesto.json", import.meta.url), "utf8")) as typeof manifest;

const manifestFinal = JSON.parse(readFileSync(new URL("../../../docs/conector-ia/ma-display-lote-final-manifesto.json", import.meta.url), "utf8")) as { ativos: (typeof manifest.ativos[number] & { origem: string; estilo: string })[] };

test("MA Display: todos os vínculos possuem ID canônico único, ativo existente e metadados explícitos", () => {
  const ids = new Set(ICONES_MA.map(i => i.id));
  assert.equal(bindings.size, entries.length, "sem vínculos duplicados");
  assert.equal(bindings.size, ICONES_MA.length, "cobertura integral dos IDs canônicos");
  assert.equal(bindings.size, 127, "baseline do lote final");
  for (const [id, entry] of bindings) {
    assert.ok(ids.has(id), "ID inexistente: " + id);
    assert.match(entry.metadata, /origem:/);
    assert.match(entry.metadata, /licenca:/);
    assert.match(entry.metadata, /natureza:/);
    assert.match(entry.metadata, /geradoEm:/);
    const path = imports.get(entry.variable);
    assert.ok(path, "importação ausente: " + id);
    assert.ok(readFileSync(new URL(path, import.meta.url)).length > 0, "ativo vazio: " + id);
  }
  for (const i of ICONES_MA) {
    assert.ok(bindings.has(i.id), "ID canônico sem variante: " + i.id);
  }
});

test("MA Display: 114 imagens novas mantêm o vínculo, SHA-256, formato e resolução 256x256", () => {
  assert.equal(manifest.ativos.length, 22);
  assert.equal(new Set(manifest.ativos.map(a => a.id)).size, 22);
  assert.equal(manifestLote03.ativos.length, 18);
  assert.equal(manifestLote04.ativos.length, 19);
  assert.equal(manifestFinal.ativos.length, 55);
  assert.equal(manifestFinal.ativos.filter(a => a.origem === "biblioteca-canonica-ma").length, 43);
  const origemPorId = new Map(manifestFinal.ativos.map(a => [a.id, a.origem]));
  const todos = [...manifest.ativos, ...manifestLote03.ativos, ...manifestLote04.ativos, ...manifestFinal.ativos];
  assert.equal(new Set(todos.map(a => a.id)).size, 114);
  for (const a of todos) {
    const entry = bindings.get(a.id);
    assert.ok(entry, a.id);
    assert.ok(entry.metadata.includes('origem: "' + (origemPorId.get(a.id) ?? "modelo-imagem-chatgpt") + '"'), a.id);
    assert.match(entry.metadata, /natureza: "ilustrativo"/);
    const path = imports.get(entry.variable);
    assert.ok(path?.endsWith("/" + a.arquivo));
    const b = readFileSync(new URL(path!, import.meta.url));
    assert.equal(b.length, a.bytes, a.id);
    assert.equal(createHash("sha256").update(b).digest("hex"), a.sha256, a.id);
    assert.equal(b.toString("ascii", 0, 4), "RIFF");
    assert.equal(b.toString("ascii", 8, 12), "WEBP");
    const kind = b.toString("ascii", 12, 16);
    let width: number, height: number;
    if (kind === "VP8 ") {
      assert.equal(b.toString("hex", 23, 26), "9d012a");
      width = b.readUInt16LE(26) & 0x3fff;
      height = b.readUInt16LE(28) & 0x3fff;
    } else if (kind === "VP8L") {
      assert.equal(b[20], 0x2f);
      const packed = b.readUInt32LE(21);
      width = (packed & 0x3fff) + 1;
      height = ((packed >>> 14) & 0x3fff) + 1;
    } else {
      assert.equal(kind, "VP8X");
      width = b.readUIntLE(24, 3) + 1;
      height = b.readUIntLE(27, 3) + 1;
    }
    assert.equal(width, 256, a.id);
    assert.equal(height, 256, a.id);
  }
});
