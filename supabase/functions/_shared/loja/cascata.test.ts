import { test } from "node:test";
import assert from "node:assert/strict";
import { montarCascata } from "./cascata.ts";
test("cascata publica somente caminhos homologados com produtos públicos",()=>{
 const nos=[
 {id:"a",pai_id:null,nome:"Motor",slug:"motor",status:"aprovado"},
 {id:"b",pai_id:"a",nome:"Cabeçote",slug:"cabecote",status:"aprovado"},
 {id:"c",pai_id:"a",nome:"Proposta",slug:"proposta",status:"proposto"},
 {id:"d",pai_id:"c",nome:"Filho",slug:"filho",status:"aprovado"},
 {id:"e",pai_id:"e",nome:"Ciclo",slug:"ciclo",status:"aprovado"},
 {id:"f",pai_id:null,nome:"Sem produto",slug:"vazio",status:"aprovado"}];
 assert.deepEqual(montarCascata(nos,["b","b","c","d","e"].map(taxonomia_no_id=>({taxonomia_no_id}))),[{nome:"Motor",slug:"motor",total:0,filhos:[{nome:"Cabeçote",slug:"cabecote",total:2,filhos:[]}]}]);
});
