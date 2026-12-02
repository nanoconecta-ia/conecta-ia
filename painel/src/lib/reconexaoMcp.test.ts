import {test} from "node:test";
import assert from "node:assert/strict";
import {consultarAgentesMcp,selecaoMcpValida,verificarAgenteMcp,estadoReservaMcp,podeEncerrarReservaMcp} from "./reconexaoMcp.ts";
const antigo={agente:"oauth:11111111-1111-1111-1111-111111111111",nome:"ChatGPT"};
const novo={agente:"oauth:22222222-2222-2222-2222-222222222222",nome:"ChatGPT"};
const consulta=(data:unknown,error:unknown=null)=>async()=>({data,error});
test("reconexão não seleciona automaticamente outra sessão de mesmo nome",async()=>{
 const lista=await consultarAgentesMcp(consulta([novo]));
 assert.equal(selecaoMcpValida(lista,antigo.agente),"");
 assert.equal(selecaoMcpValida(lista,novo.agente),novo.agente);
 assert.equal(selecaoMcpValida(lista,""),"");
 assert.equal(await verificarAgenteMcp(consulta([novo]),antigo.agente),false);
 assert.equal(await verificarAgenteMcp(consulta([novo]),novo.agente),true);
});
test("falha de rede, resposta incompleta, ID inválido ou duplicado bloqueiam o envio",async()=>{
 for(const c of [consulta(null),consulta([novo],"erro"),consulta([{agente:"outro",nome:"x"}]),consulta([novo,novo]),async()=>{throw Error("rede");}]){
  assert.equal(await verificarAgenteMcp(c,novo.agente),false);
 }
});
test("metadados descartam campos de credenciais",async()=>{
 assert.deepEqual(await consultarAgentesMcp(consulta([{...novo,token:"ignorar"}])),[novo]);
});
test("reserva vigente ou desconhecida não pode ser encerrada; vencida exige ação explícita",()=>{
 const agora=Date.parse("2026-12-02T04:00:00Z");
 assert.equal(estadoReservaMcp({status:"reivindicada",lease_ate:"2026-12-02T04:01:00Z"},agora),"reserva_ativa");
 assert.equal(podeEncerrarReservaMcp({status:"reivindicada",lease_ate:"2026-12-02T04:01:00Z"},agora),false);
 assert.equal(podeEncerrarReservaMcp({status:"reivindicada",lease_ate:null},agora),false);
 assert.equal(podeEncerrarReservaMcp({status:"reivindicada",lease_ate:"inválida"},agora),false);
 assert.equal(podeEncerrarReservaMcp({status:"reivindicada",lease_ate:"2026-12-02T04:00:00Z"},agora),true);
 assert.equal(podeEncerrarReservaMcp({status:"na_fila",lease_ate:null},agora),true);
 assert.equal(podeEncerrarReservaMcp({status:"concluida",lease_ate:null},agora),false);
});
