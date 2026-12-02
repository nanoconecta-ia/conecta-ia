import {test} from "node:test";
import assert from "node:assert/strict";
import {reivindicarPluginMcpIndividual} from "./fila_plugin_mcp.ts";
const tarefa_id="7b72af55-c076-4c59-91f0-bde7266d4d6b",produto_id="f51e5e2f-7c97-4e73-a31b-f78f2f848ed5",sku="82892/";
const alvo={tarefa_id,produto_id,sku};
test("reserva dirigida envia os três identificadores e contexto autenticado em uma única RPC",async()=>{
 let chamadas=0;
 const c={async rpc(fn:string,args:Record<string,unknown>){chamadas++;assert.equal(fn,"mcp_reservar_tarefa_individual");assert.deepEqual(args,{p_loja:"loja",p_dono:"oauth:sessao",p_tarefa:tarefa_id,p_produto:produto_id,p_sku:sku});return {data:{ok:true,tarefa_id},error:null};}};
 assert.deepEqual(await reivindicarPluginMcpIndividual(c,"loja","oauth:sessao",alvo),{ok:true,tarefa_id});assert.equal(chamadas,1);
});
test("sem alvo válido não chama banco",async()=>{
 const c={async rpc(){throw Error("não chamar");}};
 assert.ok("erro" in (await reivindicarPluginMcpIndividual(c,"loja","dono",{...alvo,tarefa_id:""} ) as object));
});
test("recusa do Porteiro não gera fallback",async()=>{
 let chamadas=0;const c={async rpc(){chamadas++;return {data:{erro:"Produto pausado"},error:null};}};
 assert.deepEqual(await reivindicarPluginMcpIndividual(c,"loja","dono",alvo),{erro:"Produto pausado"});assert.equal(chamadas,1);
});
test("erro de banco não declara reserva",async()=>{
 const c={async rpc(){return {data:null,error:"falha"};}};
 await assert.rejects(()=>reivindicarPluginMcpIndividual(c,"loja","dono",alvo),/não confirmada/);
});
