import {test} from "node:test";
import assert from "node:assert/strict";
import {GRUPOS_MONTADORAS_MOBIS} from "./gruposMontadorasMobis.ts";
import {iconeMA} from "./maIcones.ts";
import {logoPorNomeMontadoraMobis} from "./logoMontadoraMobis.ts";
test("grupos nacionais conservam as 51 marcas e usam glifos canônicos",()=>{
 assert.equal(GRUPOS_MONTADORAS_MOBIS.length,7);
 assert.equal(GRUPOS_MONTADORAS_MOBIS.find(g=>g.id==="pesados")?.icone,"veiculo.pesado");
 assert.equal(new Set(GRUPOS_MONTADORAS_MOBIS.flatMap(g=>[...g.marcas] as string[])).size,51);
 for(const g of GRUPOS_MONTADORAS_MOBIS){assert.ok(iconeMA(g.icone));assert.equal(new Set(g.marcas).size,g.marcas.length);}
});
test("grupo não atribui logo de outra marca nem cria imagem ausente",()=>{
 assert.deepEqual(logoPorNomeMontadoraMobis("BYD",{Kia:"https://exemplo.invalid/kia.png"}),{nome:"BYD",url:null});
 assert.deepEqual(logoPorNomeMontadoraMobis("BYD",{BYD:"https://exemplo.invalid/byd.png"}),{nome:"BYD",url:"https://exemplo.invalid/byd.png"});
});
