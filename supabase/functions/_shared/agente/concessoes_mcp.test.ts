import {test} from "node:test";
import assert from "node:assert/strict";
import {planejarConcessao,CAMPOS_CONCESSAO} from "./concessoes_mcp.ts";
const loja="fa663000-0000-0000-0000-000000000001", usuario="fa663000-0000-0000-0000-000000000002",produto="fa663000-0000-0000-0000-000000000003",tarefa="fa663000-0000-0000-0000-000000000004",agente="mcp:fa663000-0000-0000-0000-000000000005";
const alvo={produto_id:produto,tarefa_id:tarefa,sku:"CI",nome:"Peça",bling_id:"123",tipo:"mcp:cadastro"};
const base={loja_id:loja,agente_mcp:agente};
const previa={...base,acao:"concessao_previa",produto_ids:[produto]};
const confirmacao={...base,acao:"concessao_confirmar",previa:[alvo],campos:["codigo:oem"],limite_dia:1,minutos:15,confirmar:true};
const planejar=(v:unknown)=>planejarConcessao(v,loja,usuario);
test("prévia e confirmação usam RPC canônica e identidade autenticada",()=>{
 assert.deepEqual(planejar(previa),{rpc:"mcp_concessao_previa",args:{p_loja:loja,p_usuario:usuario,p_agente:agente,p_produtos:[produto]}});
 assert.deepEqual(planejar(confirmacao),{rpc:"mcp_concessao_confirmar",args:{p_loja:loja,p_usuario:usuario,p_agente:agente,p_prev:[alvo],p_campos:["codigo:oem"],p_limite:1,p_minutos:15}});
});
test("nega usuário injetado, loja divergente, legado, escopo comercial e consentimento implícito",()=>{
 for(const p of [{...previa,p_usuario:produto},{...confirmacao,usuario_id:produto},{...previa,loja_id:produto},{...previa,acao:"enfileirar_mcp"},{...confirmacao,confirmar:false},{...confirmacao,campos:["campo:preco"]},{...confirmacao,campos:["campo:estoque"]},{...confirmacao,campos:[]},{...confirmacao,campos:["codigo:oem","codigo:oem"]},{...confirmacao,minutos:120},{...confirmacao,limite_dia:0},{...confirmacao,limite_dia:101},{...previa,produto_ids:[produto,produto]},{...confirmacao,previa:[alvo,alvo]},{...confirmacao,previa:[{...alvo,preco:10}]},{...previa,agente_mcp:"qr:"+produto}]){
  assert.ok("erro" in planejar(p),JSON.stringify(p));
 }
 assert.equal(CAMPOS_CONCESSAO.length,15);
});
test("listagem e revogação sem agente substituto e com confirmação",()=>{
 assert.deepEqual(planejar({loja_id:loja,acao:"concessao_listar"}),{rpc:"mcp_concessao_listar",args:{p_loja:loja,p_usuario:usuario}});
 assert.deepEqual(planejar({loja_id:loja,acao:"concessao_revogar",concessao_id:tarefa,confirmar:true}),{rpc:"mcp_concessao_revogar",args:{p_loja:loja,p_usuario:usuario,p_concessao:tarefa}});
 assert.ok("erro" in planejar({loja_id:loja,acao:"concessao_revogar",concessao_id:tarefa,confirmar:false}));
});
