import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ICONES_APLICATIVOS_MA,iconeAplicativoMA} from "./maAplicativos.ts";
import {iconeMA} from "./maIcones.ts";
test("mapa visual cobre rotas do menu sem conceder acesso",()=>{
 const fonte=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
 const inicio=fonte.indexOf("const ITENS_PAIR:");
 const fim=fonte.indexOf("const MENU_BASE:",inicio);
 assert.ok(inicio>=0&&fim>inicio);
 const rotas=[...fonte.slice(inicio,fim).matchAll(/\["(\/[^"]*)",\s*"/g)].map(m=>m[1]);
 assert.ok(rotas.length>=25);
 for(const r of [...rotas,"/backup","/banners"])assert.ok(iconeAplicativoMA(r),"ícone canônico de "+r);
 for(const [r,id] of Object.entries(ICONES_APLICATIVOS_MA)){
  assert.equal(iconeAplicativoMA(r),id);
  assert.ok(iconeMA(id));
 }
 for(const r of ["/inexistente","constructor","__proto__","/admin"])assert.equal(iconeAplicativoMA(r),null);
 assert.equal(iconeAplicativoMA("/aprovacoes"),"raiz.auditor");
 assert.equal(iconeAplicativoMA("/catalogo-espelho"),"raiz.erp");
});