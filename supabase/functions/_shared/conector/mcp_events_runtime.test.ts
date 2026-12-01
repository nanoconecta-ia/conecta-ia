import {test} from "node:test";
import assert from "node:assert/strict";
import {portaEventosRuntime,despachoEventosRuntime} from "./mcp_events_runtime.ts";
const vals:Record<string,string>={MCP_EVENTS_ENABLED:"1",MCP_EVENTS_AES_KEY:Buffer.alloc(32,7).toString("base64"),MCP_EVENTS_CALLBACK_HOSTS:"receiver.example.com",MCP_EVENTS_WORKER_SECRET:"a".repeat(64)};
const env=(n:string)=>vals[n];
function banco(falha=false){
 let leituras=0;
 const c={from(_t:string){leituras++;return {select(){return {limit:async()=>({data:[],error:falha?{message:"schema indisponível"}:null})};}};},async rpc(){return {data:false,error:null}}};
 return {c,contagem:()=>leituras};
}
test("runtime desligado ou configuração inválida não consulta banco",async()=>{
 const b=banco();
 assert.equal(await portaEventosRuntime(b.c,()=>undefined),undefined);
 assert.equal(await portaEventosRuntime(b.c,n=>n==="MCP_EVENTS_CALLBACK_HOSTS"?"127.0.0.1":env(n)),undefined);
 assert.equal(b.contagem(),0);
});
test("runtime recusa schema incompleto e aceita configuração completa",async()=>{
 assert.equal(await portaEventosRuntime(banco(true).c,env),undefined);
 const p=await portaEventosRuntime(banco().c,env);
 assert.ok(p);assert.equal(p.urlPermitida("https://receiver.example.com/x"),true);
 assert.equal(p.urlPermitida("https://localhost/x"),false);
});
test("rota worker recusa navegador, GET, segredo incorreto e excesso de chamadas",async()=>{
 const b=banco();
 const r=(method:string,headers:Record<string,string>={})=>new Request("https://example.com/dispatch",{method,headers});
 assert.equal((await despachoEventosRuntime(r("GET"),b.c,env)).status,405);
 assert.equal((await despachoEventosRuntime(r("POST",{origin:"https://example.com","x-cron-segredo":vals.MCP_EVENTS_WORKER_SECRET}),b.c,env)).status,405);
 assert.equal((await despachoEventosRuntime(r("POST",{"x-cron-segredo":"b".repeat(64)}),b.c,env)).status,401);
 assert.equal(b.contagem(),0);
 assert.equal((await despachoEventosRuntime(r("POST",{"x-cron-segredo":vals.MCP_EVENTS_WORKER_SECRET}),b.c,n=>n==="MCP_EVENTS_ENABLED"?"0":env(n))).status,503);
 assert.equal((await despachoEventosRuntime(r("POST",{"x-cron-segredo":vals.MCP_EVENTS_WORKER_SECRET}),b.c,env)).status,429);
});

test("Vault dedicado fornece credenciais sem configurar valores Edge; não mistura fontes",async()=>{
 const b=banco();let consultas=0;
 const c={...b.c,async rpc(n:string){if(n==="mcp_eventos_credenciais"){consultas++;return {data:{aes:vals.MCP_EVENTS_AES_KEY,worker:vals.MCP_EVENTS_WORKER_SECRET},error:null};}return {data:false,error:null};}};
 const vaultEnv=(n:string)=>n==="MCP_EVENTS_AES_KEY"||n==="MCP_EVENTS_WORKER_SECRET"?undefined:env(n);
 const porta=await portaEventosRuntime(c,vaultEnv);assert.ok(porta);assert.equal(consultas,1);
 const parcial=(n:string)=>n==="MCP_EVENTS_WORKER_SECRET"?undefined:env(n);
 assert.equal(await portaEventosRuntime(c,parcial),undefined);assert.equal(consultas,1);
 const req=new Request("https://example.com/dispatch",{method:"POST",headers:{"x-cron-segredo":vals.MCP_EVENTS_WORKER_SECRET}});
 assert.equal((await despachoEventosRuntime(req,c,vaultEnv)).status,429);
 assert.equal(await portaEventosRuntime({...c,rpc:async()=>({data:null,error:{message:"Vault indisponível"}})},vaultEnv),undefined);
});
