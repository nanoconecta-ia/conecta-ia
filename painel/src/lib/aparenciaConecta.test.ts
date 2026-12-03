import {test} from "node:test";
import assert from "node:assert/strict";
import {MODELOS_CONECTA,TEMAS_CONECTA,lerAparencia,gravarAparencia,atalhosConecta,SISTEMAS_MA_VISUAIS} from "./aparenciaConecta.ts";
import {PERFIS} from "./perfilCor.ts";
import {MODELOS_VISUAIS_MOBIS} from "./layoutMobis.ts";
import {iconeMA} from "./maIcones.ts";
test("quatro modelos internos e quatro públicos independentes",()=>{
 assert.equal(MODELOS_CONECTA.length,4);assert.equal(MODELOS_VISUAIS_MOBIS.length,4);
 assert.equal(new Set(MODELOS_CONECTA.map(m=>m.id)).size,4);
 assert.equal(TEMAS_CONECTA.length,4);
 for(const t of TEMAS_CONECTA)assert.ok(PERFIS.some(p=>p.id===t.perfil));
});
test("preferencias locais com fallback seguro e atalhos restritos ao menu existente",()=>{
 const m=new Map<string,string>(),a={getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)}};
 assert.deepEqual(lerAparencia(a),{modelo:"central",tipografia:"ma-display"});
 gravarAparencia(a,"porteiro","moderna");assert.deepEqual(lerAparencia(a),{modelo:"porteiro",tipografia:"moderna"});
 m.set("conecta:modelo","<script>");assert.equal(lerAparencia(a).modelo,"central");
 assert.deepEqual(atalhosConecta("porteiro",[["/fila","Fila"],["/catalogo","Catálogo"]]),[["/fila","Fila"]]);
 assert.equal(SISTEMAS_MA_VISUAIS.length,9);
 for(const [id] of SISTEMAS_MA_VISUAIS)assert.ok(iconeMA(id));
});