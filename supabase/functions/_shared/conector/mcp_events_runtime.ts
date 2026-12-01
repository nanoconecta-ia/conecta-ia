// Composição da porta de produção. Opt-in explícito do operador; não usa API LLM nem QR.
// Configuração incompleta, ausência das tabelas ou erro de criptografia => nenhum evento anunciado.
import {chaveEventos,persistenciaEventos} from "./mcp_events_store.ts";
import {transporteEventos} from "./mcp_events_transporte.ts";
import type {PortaEventos} from "./mcp_events.ts";
import {igualConstante} from "./cripto.ts";
import {processarEventosMcp} from "./mcp_events_worker.ts";
type Cliente={from(t:string):any;rpc(n:string,a:Record<string,unknown>):PromiseLike<{data:any;error:any}>};
export async function portaEventosRuntime(c:Cliente,env:(n:string)=>string|undefined):Promise<PortaEventos|undefined>{
 if(env("MCP_EVENTS_ENABLED")!=="1")return undefined;
 const chave=env("MCP_EVENTS_AES_KEY"),raw=env("MCP_EVENTS_CALLBACK_HOSTS")??"";
 const hosts=new Set(raw.split(",").map(v=>v.trim().toLowerCase()).filter(Boolean));
 if(!chave||!hosts.size||hosts.size>5||[...hosts].some(h=>!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(h)||/^[\d.]+$/.test(h)))return undefined;
 try{
  const key=await chaveEventos(chave);
  // Não anunciar funcionalidade se a migração ainda não estiver no banco.
  const [a,b]=await Promise.all([c.from("mcp_eventos_assinaturas").select("id").limit(0),c.from("mcp_eventos_entregas").select("id").limit(0)]);
  if(a.error||b.error)return undefined;
  return {...persistenciaEventos(c,key),...transporteEventos(hosts),agora:Date.now};
 }catch{return undefined;}
}

// Rota de processamento interno; não usa credencial de plugin nem aceita dados do corpo.
// A chave de cron é dedicada ao transporte de eventos, não é a chave do Bling ou do LLM.
export async function despachoEventosRuntime(req:Request,c:Cliente,env:(n:string)=>string|undefined):Promise<Response>{
 const json=(status:number,dados:object)=>new Response(JSON.stringify(dados),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
 if(req.method!=="POST"||req.headers.has("origin"))return json(405,{erro:"Método não aceito."});
 const esperada=env("MCP_EVENTS_WORKER_SECRET");
 const recebida=req.headers.get("x-cron-segredo")??"";
 if(!esperada||!(/^[0-9a-f]{64}$/i.test(esperada))||!igualConstante(recebida,esperada))return json(401,{erro:"Não autorizado."});
 const porta=await portaEventosRuntime(c,env);
 if(!porta)return json(503,{erro:"Eventos desabilitados."});
 const l=await c.rpc("limite_chamada",{p_chave:"mcp-events:worker",p_max:4,p_janela_s:60});
 if(l.error||l.data!==true)return json(429,{erro:"Limite de despacho."});
 try{return json(200,{ok:true,...await processarEventosMcp(c,porta,5)});}
 catch{return json(503,{erro:"Despacho não confirmado."});}
}
