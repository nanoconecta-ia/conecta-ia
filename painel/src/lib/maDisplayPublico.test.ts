import assert from "node:assert/strict";
import { test } from "node:test";
import { engenhariaPublica, periodoDocumentado } from "./maDisplayPublico.ts";
const entrada={referencias:[{tipo:"oem",valor:"OEM-TESTE"},{tipo:"fabricante",valor:"MPN-TESTE"},{tipo:"similar",valor:"REF-TESTE"},{tipo:"oem",valor:"OEM-TESTE"},{tipo:"privado",valor:"NÃO PUBLICAR"}],veiculos:[{modelo:"Veículo sintético",motor:null,de:2014,ate:null,tipo:null}],especificacoes:[{campo:"altura",rotulo:"Altura",valor:"100 mm"}]};
test("R05 separa identidades, OEM e referências sem misturar classes",()=>{const d=engenhariaPublica(entrada);assert.equal(d.oem.length,1);assert.equal(d.identidade.length,1);assert.equal(d.intercambio.length,1);assert.equal(JSON.stringify(d).includes("NÃO PUBLICAR"),false);});
test("prévia não apresenta aplicações, referências ou especificações",()=>{assert.deepEqual(engenhariaPublica({...entrada,previa:true}),{identidade:[],oem:[],intercambio:[],especificacoes:[],veiculos:[]});});
test("não inventa intervalo de anos nem mercado",()=>{assert.equal(periodoDocumentado(2014,null),"2014 · fim não informado");assert.equal(periodoDocumentado(null,null),"Período não informado");assert.equal(engenhariaPublica({...entrada,veiculos:[{modelo:"Teste",motor:null,de:2020,ate:2019,tipo:null}]}).veiculos.length,0);});
