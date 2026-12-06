import {test} from "node:test";
import assert from "node:assert/strict";
import {suprimirDadosComerciais,dominioSeoAutorizado} from "./meta_publicacao_informativa.ts";
test("Mobis não expõe preço ou saldo por alteração genérica de modo",()=>{
 for(const fase of ["teste","producao"])for(const modo of ["catalogo","whatsapp","checkout","venda"])assert.equal(suprimirDadosComerciais("mobis",fase,modo),true);
});
test("outros lojistas mantêm política de modo; prévia nunca comercial",()=>{
 assert.equal(suprimirDadosComerciais("outra","teste","venda"),true);
 assert.equal(suprimirDadosComerciais("outra","producao","catalogo"),true);
 assert.equal(suprimirDadosComerciais("outra","producao","venda"),false);
});

test("domínio cadastrado não libera SEO Mobis e acesso por slug é prévia",()=>{
 assert.equal(dominioSeoAutorizado("mobis",true,"example.invalid"),null);
 assert.equal(dominioSeoAutorizado("outra",false,"example.invalid"),null);
 assert.equal(dominioSeoAutorizado("outra",true,null),null);
 assert.equal(dominioSeoAutorizado("outra",true,"example.invalid"),"example.invalid");
});
