import {test} from "node:test";
import assert from "node:assert/strict";
import {agentesOAuthUniversais,consultarAgentesMcp} from "./reconexaoMcp.ts";
test("registro universal conserva identidade OAuth, sem lista fixa de fabricantes",async()=>{
 const nomes=["ChatGPT","Claude","Antigravity","Qwen","Kimi","NVIDIA local","Llama local","Cliente futuro","ChatGPT"];
 const rows=nomes.map((nome,i)=>({nome,agente:"oauth:11111111-1111-4111-8111-"+String(i+1).padStart(12,"0")}));
 const lista=await consultarAgentesMcp(async()=>({data:[...rows,{nome:"Chave antiga",agente:"mcp:22222222-2222-4222-8222-222222222222"}],error:null}));
 assert.deepEqual(agentesOAuthUniversais(lista),rows.map(({nome,agente})=>({agente,nome})));
 assert.equal(new Set(agentesOAuthUniversais(lista).map(a=>a.agente)).size,nomes.length);
});
