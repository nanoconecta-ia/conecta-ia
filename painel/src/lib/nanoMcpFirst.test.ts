import test from "node:test";
import assert from "node:assert/strict";
import { alvoUnicoNanoMcp, pedidoNanoMcp, tarefaConfirmadaNanoMcp } from "./nanoMcpFirst.ts";
const loja="11111111-1111-4111-8111-111111111111", id="22222222-2222-4222-8222-222222222222", tarefa="33333333-3333-4333-8333-333333333333";
const agente="oauth:44444444-4444-4444-8444-444444444444";
const produto={id,sku:"82892/",nome:"Produto teste",situacao:"A"};
test("alvo único ativo e SKU exato, inclusive barra",()=>{
 assert.deepEqual(alvoUnicoNanoMcp([produto],"82892/"),produto);
 for(const v of [[],[produto,produto],[{...produto,situacao:"E"}],[{...produto,situacao:"P"}],[{...produto,sku:"82892"}]]) assert.throws(()=>alvoUnicoNanoMcp(v,"82892/"));
});
test("somente autorização OAuth explícita, produto individual e confirmação",()=>{
 assert.deepEqual(pedidoNanoMcp(loja,produto,agente,true),{loja_id:loja,acao:"enfileirar_mcp",escopo:"selecionados",produto_ids:[id],confirmar:true,agente_mcp:agente,limite:1});
 assert.throws(()=>pedidoNanoMcp(loja,produto,agente,false));
 assert.throws(()=>pedidoNanoMcp(loja,produto,"mcp:"+agente.slice(6),true));
 assert.throws(()=>pedidoNanoMcp(loja,produto,"oauth:invalido",true));
 assert.throws(()=>pedidoNanoMcp(loja,{...produto,situacao:"E"},agente,true));
});
test("retorno exige tarefa persistida para o produto correto; não presume sucesso",()=>{
 const ok={ok:true,tarefas:[{produto_id:id,tarefa_id:tarefa}],ignoradas:[]};
 assert.equal(tarefaConfirmadaNanoMcp(ok,id),tarefa);
 for(const v of [null,{...ok,ok:false},{...ok,tarefas:[]},{...ok,tarefas:[{produto_id:loja,tarefa_id:tarefa}]},{...ok,ignoradas:[{}]}]) assert.throws(()=>tarefaConfirmadaNanoMcp(v,id));
});
