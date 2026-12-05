import assert from "node:assert/strict";
import { test } from "node:test";
import { geometriaEpc } from "./epc_overlay.ts";
const n = { no_id: "sintetico", pnc: "26300", vinculo_documentado: true, licenca_registrada: true, x: 0.25, y: 0.5, poligono: [{x:0,y:0},{x:1,y:0},{x:0,y:1}] };
test("escala normalizada mantém alinhamento da prancha", () => {
 const g=geometriaEpc(n,1000,800);
 assert.deepEqual(g?.pin,{cx:250,cy:400});
 assert.equal(g?.points,"0,0 1000,0 0,800");
 assert.deepEqual(geometriaEpc(n,500,400)?.pin,{cx:125,cy:200});
});
test("licença e vínculo são obrigatórios", () => {
 assert.equal(geometriaEpc({...n,licenca_registrada:false},1000,800),null);
 assert.equal(geometriaEpc({...n,vinculo_documentado:false},1000,800),null);
});
test("não aceita dimensões inválidas ou coordenada injetada", () => {
 assert.equal(geometriaEpc(n,0,800),null);
 assert.equal(geometriaEpc({...n,x:2,poligono:[{x:"0 onload=x",y:0},{x:1,y:0},{x:0,y:1}]},1000,800),null);
});
test("não inventa posição e rejeita polígono degenerado", () => {
 assert.equal(geometriaEpc({...n,x:null,y:null,poligono:[{x:0,y:0},{x:0.5,y:0.5},{x:1,y:1}]},1000,800),null);
});
