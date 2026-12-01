import {test} from "node:test";
import assert from "node:assert/strict";
import {montadorasDoCatalogo,aplicacoesDaMontadora,type AplicacaoMontadora} from "./montadoras.ts";
const h="00000000-0000-0000-0000-000000000001",k="00000000-0000-0000-0000-000000000002",f="00000000-0000-0000-0000-000000000003";
const app=(produto_id:string,montadora_id:string|null,modelo="HR"):AplicacaoMontadora=>({produto_id,montadora_id,modelo,motorizacao:null,ano_inicial:null,ano_final:null});
const aplicacoes=[app("p1",h),app("p1",h),app("p2",k,"Bongo"),app("p1",k,"Bongo"),app("p3",null,"Ford Ranger")];
const nomes=[{id:h,nome:"Hyundai"},{id:k,nome:"Kia"},{id:f,nome:"Ford"}];
test("somente montadoras com vínculo aprovado; conta SKUs únicos, não presume marca por texto",()=>{
  assert.deepEqual(montadorasDoCatalogo(aplicacoes,nomes),[{id:h,nome:"Hyundai",total:1},{id:k,nome:"Kia",total:2}]);
});
test("filtro por ID real da montadora mantém mesma aplicação, sem ampliar consulta em erro",()=>{
  const disponiveis=montadorasDoCatalogo(aplicacoes,nomes);
  assert.deepEqual(aplicacoesDaMontadora(aplicacoes,h,disponiveis).map(a=>a.produto_id),["p1","p1"]);
  assert.deepEqual(aplicacoesDaMontadora(aplicacoes,f,disponiveis),[]);
  assert.deepEqual(aplicacoesDaMontadora(aplicacoes,k,[]),[]);
  assert.equal(aplicacoesDaMontadora(aplicacoes,"",disponiveis).length,aplicacoes.length);
});
