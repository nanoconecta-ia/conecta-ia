// MCP Events: protocolo puro. Sem rede nem persistência implícita.
// A porta de produção só pode ser ligada com armazenamento durável e transporte HTTPS fixado ao IP validado.
import { igualConstante, sha256Hex } from "./cripto.ts";
import type { ChaveMcp } from "./gateway.ts";
export const EVENTO_ENRIQUECIMENTO = "enriquecimento.solicitado";
export const MAX_TTL_MS = 24*60*60*1000;
export const ROTACAO_MS = 5*60*1000;
const enc = new TextEncoder();
const bytes64 = (b:Uint8Array) => btoa(String.fromCharCode(...b));
const regId = /^[a-zA-Z0-9_-]{1,100}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type PrincipalEventos = {loja:string;usuario:string;credencial:string};
export interface AssinaturaEventos {
 id:string;principal:PrincipalEventos;url:string;secret:string;expira_em:number;criada_em:number;
 anterior?:{secret:string;ate:number};
 revisao?:string;
}
export interface EventoEnriquecimento {
 eventId:string;name:typeof EVENTO_ENRIQUECIMENTO;timestamp:string;data:{tarefa_id:string};cursor:null;
}
export interface PortaEventos {
 // Storage must encrypt callback URL + secrets, enforce tenant/principal, CAS revisions and expiry.
 obter(id:string,principal:PrincipalEventos):Promise<AssinaturaEventos|null>;
 salvar(a:AssinaturaEventos,anterior:AssinaturaEventos|null):Promise<boolean>;
 excluir(id:string,principal:PrincipalEventos):Promise<void>;
 // Authorization is rechecked at delivery time against current account and exact credential.
 autorizado(principal:PrincipalEventos):Promise<boolean>;
 // Must validate host and pin resolved public IP preserving TLS hostname on every POST; never redirect.
 post(url:string,body:string,headers:Record<string,string>):Promise<{status:number;body:string}>;
 urlPermitida(url:string):boolean;
 agora():number;
}
export class ErroEventos extends Error {
 readonly codigo:number;
 readonly motivo:string;
 constructor(codigo:number,motivo:string){super("MCP Events: "+motivo);this.codigo=codigo;this.motivo=motivo;}
}
const recusar=(c:number,m:string):never=>{throw new ErroEventos(c,m);};
export function principalEventos(chave:ChaveMcp):PrincipalEventos|null {
 if(!chave.escopos.includes("leitura")||!chave.escopos.includes("propor")||!chave.loja_id||!chave.criada_por||!chave.chave_id)return null;
 return {loja:chave.loja_id,usuario:chave.criada_por,credencial:(chave.via==="oauth"?"oauth:":"mcp:")+chave.chave_id};
}
export function listarEventos(){
 return {events:[{name:EVENTO_ENRIQUECIMENTO,description:"Uma tarefa de enriquecimento cadastral foi solicitada pelo lojista no Conecta.IA. Consulte a fila e reivindique pelo MCP autorizado. Não equivale a aprovação ou publicação.",delivery:["webhook"],
 inputSchema:{type:"object",properties:{},additionalProperties:false},
 payloadSchema:{type:"object",properties:{tarefa_id:{type:"string",format:"uuid"}},required:["tarefa_id"],additionalProperties:false}}]};
}
export function segredoWebhook(secret:unknown):Uint8Array {
 if(typeof secret!=="string"||!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret)||secret.length>100) return recusar(-32602,"secret_invalid");
 try{const raw=atob(secret.slice(6));if(raw.length<24||raw.length>64)return recusar(-32602,"secret_invalid");return Uint8Array.from(raw,c=>c.charCodeAt(0));}
 catch{return recusar(-32602,"secret_invalid");}
}
export async function assinaturaWebhook(secret:string,id:string,segundos:number,body:string){
 if(!regId.test(id)||!Number.isSafeInteger(segundos)||segundos<=0)throw new Error("identidade de evento inválida");
 const key=await crypto.subtle.importKey("raw",segredoWebhook(secret) as Uint8Array<ArrayBuffer>,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const sig=await crypto.subtle.sign("HMAC",key,enc.encode(id+"."+segundos+"."+body));
 return "v1,"+bytes64(new Uint8Array(sig));
}
async function headers(a:AssinaturaEventos,id:string,body:string,now:number,rotacao:boolean){
 const segundos=Math.floor(now/1000);
 const assinaturas=[await assinaturaWebhook(a.secret,id,segundos,body)];
 if(rotacao&&a.anterior&&a.anterior.ate>now)assinaturas.push(await assinaturaWebhook(a.anterior.secret,id,segundos,body));
 return {"Content-Type":"application/json","webhook-id":id,"webhook-timestamp":String(segundos),"webhook-signature":assinaturas.join(" "),"X-MCP-Subscription-Id":a.id};
}
function objeto(v:unknown):Record<string,unknown>{
 if(!v||typeof v!=="object"||Array.isArray(v))return recusar(-32602,"invalid_params");
 return v as Record<string,unknown>;
}
function parametros(p:unknown,porta:PortaEventos){
 const o=objeto(p);
 if(o.name!==EVENTO_ENRIQUECIMENTO||Object.keys(objeto(o.arguments??{})).length!==0) return recusar(-32602,"invalid_event_or_filter");
 if(o.cursor!=null)return recusar(-32602,"replay_not_supported");
 const d=objeto(o.delivery);
 if(d.mode!=="webhook"||typeof d.url!=="string"||d.url.length>2048||!porta.urlPermitida(d.url))return recusar(-32015,"callback_not_allowed");
 const u=new URL(d.url);
 if(u.protocol!=="https:"||u.username||u.password||u.hash||(u.port&&u.port!=="443"))return recusar(-32015,"callback_not_allowed");
 return {o,d,url:u.href};
}
async function idAssinatura(principal:PrincipalEventos,url:string){
 return "sub_"+await sha256Hex(JSON.stringify([principal.loja,principal.usuario,principal.credencial,EVENTO_ENRIQUECIMENTO,url]));
}
export async function tratarEventoMcp(metodo:string,params:unknown,chave:ChaveMcp,porta:PortaEventos){
 const principal=principalEventos(chave);
 if(!principal||!await porta.autorizado(principal))return recusar(-32001,"not_authorized");
 if(metodo==="events/list")return listarEventos();
 if(metodo!=="events/subscribe"&&metodo!=="events/unsubscribe")return recusar(-32601,"unknown_method");
 const {o,d,url}=parametros(params,porta);
 const id=await idAssinatura(principal,url);
 if(metodo==="events/unsubscribe"){await porta.excluir(id,principal);return {};}
 segredoWebhook(d.secret);
 if(o.ttlMs!==undefined&&o.ttlMs!==null&&(typeof o.ttlMs!=="number"||!Number.isSafeInteger(o.ttlMs)||o.ttlMs<1000))return recusar(-32602,"invalid_ttl");
 const now=porta.agora(),ttl=typeof o.ttlMs==="number"?Math.min(o.ttlMs,MAX_TTL_MS):MAX_TTL_MS;
 const anterior=await porta.obter(id,principal);
 const nova:AssinaturaEventos={id,principal,url,secret:d.secret as string,expira_em:now+ttl,criada_em:anterior&&anterior.expira_em>now?anterior.criada_em:now};
 if(anterior&&anterior.expira_em>now&&anterior.secret!==nova.secret)nova.anterior={secret:anterior.secret,ate:Math.min(now+ROTACAO_MS,anterior.expira_em)};
 else if(anterior?.anterior&&anterior.anterior.ate>now)nova.anterior=anterior.anterior;
 // Verifica URL e novo segredo antes de aceitar. Não entrega dado de aplicação nesta requisição.
 const challenge=bytes64(crypto.getRandomValues(new Uint8Array(32))),verId="verify_"+crypto.randomUUID();
 const body=JSON.stringify({type:"verification",challenge});
 let r:{status:number;body:string};
 try{r=await porta.post(url,body,await headers(nova,verId,body,now,false));}
 catch{return recusar(-32015,"callback_unreachable");}
 let echo:unknown;try{echo=JSON.parse(r.body).challenge;}catch{/* resposta inválida */}
 if(r.status<200||r.status>=300||typeof echo!=="string"||!igualConstante(echo,challenge)||porta.agora()-now>30000)return recusar(-32015,"challenge_failed");
 if(!await porta.autorizado(principal))return recusar(-32001,"not_authorized");
 if(!await porta.salvar(nova,anterior))return recusar(-32000,"subscription_changed_retry");
 return {id,refreshBefore:new Date(nova.expira_em).toISOString(),cursor:null,truncated:false};
}
export async function criarEvento(tarefaId:string,ocorreu:number):Promise<EventoEnriquecimento>{
 if(!uuid.test(tarefaId)||!Number.isSafeInteger(ocorreu))throw new Error("evento inválido");
 return {eventId:"evt_"+await sha256Hex(JSON.stringify([EVENTO_ENRIQUECIMENTO,tarefaId])),name:EVENTO_ENRIQUECIMENTO,timestamp:new Date(ocorreu).toISOString(),data:{tarefa_id:tarefaId},cursor:null};
}
// Entrega de UM registro durável já selecionado pelo worker autorizado. O chamador controla
// lock, idempotência, retries e estado do outbox. 2xx confirma transporte, NÃO pesquisa concluída.
export async function entregarEvento(porta:PortaEventos,id:string,principal:PrincipalEventos,evento:EventoEnriquecimento){
 const a=await porta.obter(id,principal),now=porta.agora();
 if(!a||a.expira_em<=now||!await porta.autorizado(principal)||!porta.urlPermitida(a.url))return {estado:"encerrar" as const};
 const eventoEsperado=await criarEvento(evento.data.tarefa_id,Date.parse(evento.timestamp));
 if(JSON.stringify(evento)!==JSON.stringify(eventoEsperado)||Date.parse(evento.timestamp)<a.criada_em)return {estado:"encerrar" as const};
 const body=JSON.stringify(evento);
 try{
  const r=await porta.post(a.url,body,await headers(a,evento.eventId,body,now,true));
  if(r.status>=200&&r.status<300)return {estado:"recebido" as const};
  if(r.status===410||r.status===413||r.status>=300&&r.status<400)return {estado:"encerrar" as const};
  return {estado:"repetir" as const};
 }catch{return {estado:"repetir" as const};}
}
