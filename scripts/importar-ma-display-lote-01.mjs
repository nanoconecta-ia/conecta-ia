// Importador local do lote 01. Não faz commit, push ou deploy.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const root = fileURLToPath(new URL("../", import.meta.url));
if (!process.argv[2]) throw Error("Uso: node scripts/importar-ma-display-lote-01.mjs <pasta-extraida-do-zip>");
const source = resolve(process.argv[2]);
const manifest = JSON.parse(await readFile(resolve(root, "docs/conector-ia/ma-display-lote-01-manifesto.json"), "utf8"));
const mapPath = resolve(root, "painel/src/lib/maIconesRealistas.ts");
const canon = await readFile(resolve(root, "painel/src/lib/maIcones.ts"), "utf8");
let map = await readFile(mapPath, "utf8");
const assets = [];
for (const a of manifest.ativos) {
  if (!/^sistema\.[a-z-]+$/.test(a.id) || !/^[a-z-]+\.webp$/.test(a.arquivo) || !canon.includes('c("' + a.id + '"')) throw Error("ID ou arquivo inválido: " + a.id);
  const bytes = await readFile(resolve(source, a.arquivo));
  if (bytes.length !== a.bytes || createHash("sha256").update(bytes).digest("hex") !== a.sha256) throw Error("Arquivo divergente: " + a.arquivo);
  const slug = a.arquivo.slice(0, -5);
  const varName = slug + "Lote01Webp";
  const relative = "../assets/ma-display-pilot/raster/" + a.arquivo;
  const destination = resolve(root, "painel/src/assets/ma-display-pilot/raster", a.arquivo);
  const existing = await readFile(destination).catch(e => { if (e.code !== "ENOENT") throw e; return null; });
  if (existing && !existing.equals(bytes)) throw Error("Destino existente e diferente: " + destination);
  const imp = 'import ' + varName + ' from "' + relative + '";';
  const entry = '  "' + a.id + '": { arquivo: ' + varName + ', origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Lote 01 — candidato; não prova identidade nem aplicação de produto." },';
  const hasEntry = map.includes('"' + a.id + '":');
  if (hasEntry && (!map.includes(entry) || !map.includes(imp))) throw Error("Vínculo existente diferente: " + a.id);
  if (!hasEntry) {
    const interfaceMarker = "export interface AtivoRealistaMA";
    const mapMarker = "\n};\n\nexport function realistaMA";
    if (!map.includes(interfaceMarker) || !map.includes(mapMarker)) throw Error("Estrutura do mapa mudou; revisar manualmente.");
    map = map.replace(interfaceMarker, imp + "\n\n" + interfaceMarker).replace(mapMarker, "\n" + entry + mapMarker);
  }
  assets.push({ destination, bytes });
}
if (!map.includes('origem: "modelo-imagem-canva" | "modelo-imagem-chatgpt"')) {
  const old = 'origem: "modelo-imagem-canva" |';
  if (!map.includes(old)) throw Error("Tipo de origem mudou; revisar manualmente.");
  map = map.replace(old, 'origem: "modelo-imagem-canva" | "modelo-imagem-chatgpt" |');
}
for (const a of assets) { await mkdir(dirname(a.destination), { recursive: true }); await writeFile(a.destination, a.bytes); }
await writeFile(mapPath, map, "utf8");
console.log("4 ativos candidatos importados e verificados. Revisar diff, direitos de uso público e testes antes do merge.");
