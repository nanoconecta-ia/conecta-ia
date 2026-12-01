import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {tratarEventoMcp,criarEvento,entregarEvento,assinaturaWebhook,segredoWebhook,type AssinaturaEventos,type PortaEventos,EVENTO_ENRIQUECIMENTO} from "./mcp_events.ts";
import {ipv4Publico,urlCallback,transporteEventos} from "./mcp_events_transporte.ts";
import {tratarMcp,type ChaveMcp,type PortasGateway} from "./gateway.ts";
const t=Date.parse("2026-12-01T18:00:00Z");
const key:ChaveMcp={chave_id:"k1",loja_id:"l1",criada_por:"u1",nome:"teste",escopos:["leitura","propor"]};
const secret="whsec_"+Buffer.alloc(32,7).toString("base64");
const secret2="whsec_"+Buffer.alloc(32,9).toString("base64");
const tarefa="b6f64d7a-6de5-4dd1-874f-7e530754d118";
const url="https://receiver.example.com/callback";
const params={name:EVENTO_ENRIQUECIMENTO,arguments:{},delivery:{mode:"webhook",url,secret},cursor:null};
function ambiente(){
 const mapa=new Map<string,AssinaturaEventos>();let now=t,ativo=true,resposta=200,challengeOk=true;
 const posts:{body:string;headers:Record<string,string>}[]=[];
 const porta:PortaEventos={
  async obter(id,p){const a=mapa.get(id);return a&&JSON.stringify(a.principal)===JSON.stringify(p)?structuredClone(a):null;},
  async salvar(a,anterior){const atual=mapa.get(a.id)??null;if(JSON.stringify(atual)!==JSON.stringify(anterior))return false;mapa.set(a.id,structuredClone(a));return true;},
  async excluir(id,p){const a=mapa.get(id);if(a&&JSON.stringify(a.principal)===JSON.stringify(p))mapa.delete(id);},
  async autorizado(){return ativo;},
  urlPermitida(u){return !!urlCallback(u,new Set(["receiver.example.com"]));},
  agora(){return now;},
  async post(_u,body,headers){posts.push({body,headers});const b=JSON.parse(body);return {status:resposta,body:JSON.stringify({challenge:challengeOk?b.challenge:"errado"})};}
 };
 return {porta,mapa,posts,tempo:(n:number)=>now=n,revogar:()=>ativo=false,responder:(n:number)=>resposta=n,invalidar:()=>challengeOk=false};
}
test("descoberta só com os escopos de leitura e proposta; segredo inválido recusado",async()=>{
 const a=ambiente();
 await assert.rejects(tratarEventoMcp("events/list",{}, {...key,escopos:["leitura"]},a.porta),/not_authorized/);
 assert.throws(()=>segredoWebhook("whsec_"+Buffer.alloc(8).toString("base64")));
 assert.equal((await tratarEventoMcp("events/list",{},key,a.porta) as any).events[0].name,EVENTO_ENRIQUECIMENTO);
});
test("HMAC corresponde aos bytes exatos e chave conhecida",async()=>{
 const body='{"data":{"tarefa_id":"x"}}',id="evt_x",seg=Math.floor(t/1000);
 assert.equal(await assinaturaWebhook(secret,id,seg,body),"v1,"+createHmac("sha256",Buffer.alloc(32,7)).update(id+"."+seg+"."+body).digest("base64"));
});
test("challenge inválido não cria assinatura; URL fora da allowlist não acessa rede",async()=>{
 const a=ambiente();a.invalidar();
 await assert.rejects(tratarEventoMcp("events/subscribe",params,key,a.porta),/challenge_failed/);
 assert.equal(a.mapa.size,0);assert.equal(a.posts.length,1);
 await assert.rejects(tratarEventoMcp("events/subscribe",{...params,delivery:{...params.delivery,url:"https://127.0.0.1/"}},key,a.porta),/callback_not_allowed/);
 assert.equal(a.posts.length,1);
});
test("assinatura idempotente, isolada por principal e rotacionada; expira",async()=>{
 const a=ambiente();
 const r=await tratarEventoMcp("events/subscribe",params,key,a.porta) as any;
 const r2=await tratarEventoMcp("events/subscribe",{...params,delivery:{...params.delivery,secret:secret2}},key,a.porta) as any;
 assert.equal(r.id,r2.id);assert.equal(a.mapa.size,1);
 const outra=await tratarEventoMcp("events/subscribe",params,{...key,loja_id:"l2"},a.porta) as any;
 assert.notEqual(outra.id,r.id);assert.equal(a.mapa.size,2);
 const evento=await criarEvento(tarefa,t+1);
 const p=a.mapa.get(r.id)!.principal;
 assert.equal((await entregarEvento(a.porta,r.id,p,evento)).estado,"recebido");
 assert.equal(a.posts.at(-1)!.headers["webhook-signature"].split(" ").length,2);
 assert.deepEqual(Object.keys(JSON.parse(a.posts.at(-1)!.body).data),["tarefa_id"]);
 a.tempo(t+25*3600000);
 assert.equal((await entregarEvento(a.porta,r.id,p,evento)).estado,"encerrar");
});
test("unsubscribe idempotente, revogação impede entrega, falhas preservam eventId",async()=>{
 const a=ambiente(),r=await tratarEventoMcp("events/subscribe",params,key,a.porta) as any,p=a.mapa.get(r.id)!.principal,evento=await criarEvento(tarefa,t+1);
 a.responder(503);assert.equal((await entregarEvento(a.porta,r.id,p,evento)).estado,"repetir");
 a.responder(200);assert.equal((await entregarEvento(a.porta,r.id,p,evento)).estado,"recebido");
 assert.equal(a.posts.at(-1)!.headers["webhook-id"],a.posts.at(-2)!.headers["webhook-id"]);
 a.responder(410);assert.equal((await entregarEvento(a.porta,r.id,p,evento)).estado,"encerrar");
 await tratarEventoMcp("events/unsubscribe",params,key,a.porta);await tratarEventoMcp("events/unsubscribe",params,key,a.porta);assert.equal(a.mapa.size,0);
 const b=await tratarEventoMcp("events/subscribe",params,key,{...a.porta,post:async(_u,body)=>({status:200,body:JSON.stringify({challenge:JSON.parse(body).challenge})})}) as any;
 a.revogar();assert.equal((await entregarEvento(a.porta,b.id,p,evento)).estado,"encerrar");
});
test("callback fechado por host, protocolo, porta, usuário, IP e rede reservada",async()=>{
 const hosts=new Set(["receiver.example.com"]);
 for(const u of ["http://receiver.example.com","https://receiver.example.com:444","https://user@receiver.example.com","https://receiver.example.com.evil.test","https://127.0.0.1","https://receiver.example.com/#x"])assert.equal(urlCallback(u,hosts),null,u);
 for(const ip of ["127.0.0.1","10.0.0.1","172.16.0.1","169.254.169.254","192.168.0.1","100.64.0.1","198.18.1.1","192.0.2.1","203.0.113.1","::1","::ffff:127.0.0.1"])assert.equal(ipv4Publico(ip),false,ip);
 assert.equal(ipv4Publico("8.8.8.8"),true);
 await assert.rejects(transporteEventos(hosts).post("https://127.0.0.1","{}",{}),/recusado/);
});
test("gateway autentica eventos, não anuncia quando desligado, não vaza segredo",async()=>{
 const a=ambiente();
 const p:PortasGateway={validarChave:async()=>key,limite:async()=>true,contexto:()=>{throw Error("contexto não necessário");}};
 const chamar=(method:string,params:unknown,portas:PortasGateway,token=true)=>tratarMcp({metodo:"POST",cabecalhos:token?{authorization:"Bearer cia_mcp_"+"a".repeat(43)}:{},corpo:JSON.stringify({jsonrpc:"2.0",id:1,method,params})},portas);
 assert.equal(JSON.parse((await chamar("initialize",{},p)).corpo).result.capabilities.events,undefined);
 assert.equal(JSON.parse((await chamar("events/list",{},p)).corpo).error.code,-32601);
 const ativo={...p,eventos:a.porta};
 assert.deepEqual(JSON.parse((await chamar("initialize",{},ativo)).corpo).result.capabilities.events,{});
 assert.equal((await chamar("events/list",{},ativo,false)).status,401);
 const r=await chamar("events/subscribe",params,ativo);assert.equal(r.corpo.includes(secret),false);assert.ok(JSON.parse(r.corpo).result.id);
});
