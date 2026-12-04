import {test} from "node:test";import assert from "node:assert/strict";
import {interpretarFacetasMA,logoSeguroMA,caminhoCategoriaMA} from "./maFacetas.ts";
const a="11111111-1111-1111-1111-111111111111",b="22222222-2222-2222-2222-222222222222";
const no=(id:string,pai_id:string|null)=>({id,pai_id,nome:id,total:1,slug:null,logo:null});
test("facetas validadas, mídia HTTPS sem credenciais",()=>{const d=interpretarFacetasMA({ok:true,total:1,ids:[a],marcas:[{id:"marca",nome:"Marca",total:1,logo:"javascript:alert(1)"}],montadoras:[],categorias:[no(a,null),no(b,a)]});assert.ok(d);assert.equal(d.marcas[0].logo,null);assert.equal(logoSeguroMA("https://u:p@fixture.invalid/a.png"),null);assert.equal(logoSeguroMA("https://fixture.invalid/a.png"),"https://fixture.invalid/a.png");assert.deepEqual(caminhoCategoriaMA(d.categorias,b).map(x=>x.id),[a,b]);});
test("resposta adulterada e ciclo de taxonomia",()=>{assert.equal(interpretarFacetasMA({ok:true,total:1,ids:[a,a],marcas:[],montadoras:[],categorias:[]}),null);assert.equal(interpretarFacetasMA({ok:true,total:1,ids:["inválido"],marcas:[],montadoras:[],categorias:[]}),null);assert.deepEqual(caminhoCategoriaMA([no(a,b),no(b,a)],a),[]);});
