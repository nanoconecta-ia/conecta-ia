import { test } from "node:test";
import assert from "node:assert/strict";
import { lerPaginasTaxonomia } from "./paginacaoTaxonomia.ts";

test("lê os 1268 registros, além do limite de 1000", async () => {
 const dados = Array.from({length:1268},(_,i)=>({id:String(i).padStart(5,"0")}));
 const chamadas: number[][] = [];
 const itens = await lerPaginasTaxonomia(async (inicio,fim)=>{
   chamadas.push([inicio,fim]); return {data:dados.slice(inicio,fim+1),count:dados.length,error:null};
 });
 assert.deepEqual(itens,dados);
 assert.deepEqual(chamadas,[[0,499],[500,999],[1000,1499]]);
});
test("respeita limite menor do servidor e não perde registros",async()=>{
 const dados=Array.from({length:21},(_,i)=>({id:String(i)}));
 assert.deepEqual(await lerPaginasTaxonomia(async (a,b)=>({data:dados.slice(a,Math.min(b+1,a+7)),count:21,error:null})),dados);
});
test("vazio, erro, contagem variável, repetição e página incompleta",async()=>{
 assert.deepEqual(await lerPaginasTaxonomia(async()=>({data:[],count:0,error:null})),[]);
 await assert.rejects(lerPaginasTaxonomia(async()=>({data:null,count:null,error:"falhou"})));
 await assert.rejects(lerPaginasTaxonomia(async a=>({data:[{id:String(a)}],count:a?3:2,error:null}),1));
 await assert.rejects(lerPaginasTaxonomia(async()=>({data:[{id:"igual"}],count:2,error:null}),1));
 await assert.rejects(lerPaginasTaxonomia(async()=>({data:[],count:2,error:null})));
});
