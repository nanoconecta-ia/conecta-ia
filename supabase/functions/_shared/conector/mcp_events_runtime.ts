// Composição da porta de produção. Opt-in explícito do operador; não usa API LLM nem QR.
// Configuração incompleta, ausência das tabelas ou erro de criptografia => nenhum evento anunciado.
import {chaveEventos,persistenciaEventos} from "./mcp_events_store.ts";
import {transporteEventos} from "./mcp_events_transporte.ts";
import type {PortaEventos} from "./mcp_events.ts";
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
