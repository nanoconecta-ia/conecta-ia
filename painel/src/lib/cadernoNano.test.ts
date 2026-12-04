import {test} from "node:test";
import assert from "node:assert/strict";
import {montarRascunhoNano,rascunhoNanoValido,LIMITE_RASCUNHO_NANO} from "./cadernoNano.ts";
test("caderno preserva identidade, não inventa categoria nem fontes, não concede execução",()=>{
 const t=montarRascunhoNano({id:"p1",sku:"ABC",nome:"Cabeçote",marca:null,taxonomia_no_id:null},null,{objetivo:"Conferir OEM",evidencias:"EPC a verificar"});
 assert.match(t,/Produto ID: p1/);assert.match(t,/SKU: ABC/);assert.match(t,/Taxonomia registrada: a confirmar/);assert.match(t,/EPC a verificar/);assert.match(t,/Não aprove, publique ou grave no ERP/);
 assert.ok(rascunhoNanoValido(t));assert.ok(!rascunhoNanoValido("x".repeat(LIMITE_RASCUNHO_NANO+1)));
 assert.match(montarRascunhoNano(null,null,{objetivo:"",evidencias:""}),/não presumir identidade/);
});