// Adaptador de persistência para MCP Events. Não está ligado no Edge de produção.
// A chave AES de 256 bits deve vir de secret dedicado do servidor, nunca da UI ou do MCP.
import type {AssinaturaEventos,PortaEventos,PrincipalEventos} from "./mcp_events.ts";
type Cliente={from(t:string):any;rpc(n:string,a:Record<string,unknown>):PromiseLike<{data:any;error:any}>};
type Registro={id:string;loja_id:string;usuario_id:string;credencial:string;revisao:string;cifrado:string;criada_em:string;expira_em:string};
const tabela="mcp_eventos_assinaturas";
const COLS="id,loja_id,usuario_id,credencial,revisao,cifrado,criada_em,expira_em";
const enc=new TextEncoder();
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b));
const dec64=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
export async function chaveEventos(base64:string):Promise<CryptoKey>{
 if(!/^[A-Za-z0-9+/]{43}=$/.test(base64))throw Error("chave de eventos inválida");
 const raw=dec64(base64);
 if(raw.length!==32)throw Error("chave de eventos inválida");
 return crypto.subtle.importKey("raw",raw as Uint8Array<ArrayBuffer>,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
const aad=(id:string,p:PrincipalEventos)=>enc.encode(JSON.stringify([id,p.loja,p.usuario,p.credencial]));
export async function cifrarAssinatura(a:AssinaturaEventos,key:CryptoKey):Promise<string>{
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const texto=JSON.stringify({url:a.url,secret:a.secret,anterior:a.anterior??null});
 const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(a.id,a.principal)},key,enc.encode(texto));
 return b64(iv)+"."+b64(new Uint8Array(ct));
}
export async function decifrarAssinatura(r:Registro,key:CryptoKey):Promise<AssinaturaEventos>{
 const principal={loja:r.loja_id,usuario:r.usuario_id,credencial:r.credencial};
 const partes=r.cifrado.split(".");
 if(partes.length!==2)throw Error("assinatura inválida");
 const iv=dec64(partes[0]);
 if(iv.length!==12)throw Error("assinatura inválida");
 const texto=await crypto.subtle.decrypt({name:"AES-GCM",iv:iv as Uint8Array<ArrayBuffer>,additionalData:aad(r.id,principal)},key,dec64(partes[1]) as Uint8Array<ArrayBuffer>);
 const dados=JSON.parse(new TextDecoder().decode(texto));
 return {id:r.id,principal,url:dados.url,secret:dados.secret,anterior:dados.anterior??undefined,criada_em:Date.parse(r.criada_em),expira_em:Date.parse(r.expira_em),revisao:r.revisao};
}
function escopo(q:any,id:string,p:PrincipalEventos){return q.eq("id",id).eq("loja_id",p.loja).eq("usuario_id",p.usuario).eq("credencial",p.credencial);}
export function persistenciaEventos(c:Cliente,key:CryptoKey):Pick<PortaEventos,"obter"|"salvar"|"excluir"|"autorizado">{
 return {
  async obter(id,p){
   const r=await escopo(c.from(tabela).select(COLS),id,p).maybeSingle();
   if(r.error)throw Error("assinatura indisponível");
   return r.data?decifrarAssinatura(r.data as Registro,key):null;
  },
  async salvar(a,anterior){
   const row={id:a.id,loja_id:a.principal.loja,usuario_id:a.principal.usuario,credencial:a.principal.credencial,revisao:crypto.randomUUID(),cifrado:await cifrarAssinatura(a,key),criada_em:new Date(a.criada_em).toISOString(),expira_em:new Date(a.expira_em).toISOString()};
   // Compare-and-set por revisão aleatória; refresh concorrente jamais sobrescreve silenciosamente.
   if(anterior&&!anterior.revisao)return false;
   const q=anterior?escopo(c.from(tabela).update(row),a.id,a.principal).eq("revisao",anterior.revisao):c.from(tabela).upsert(row,{onConflict:"id",ignoreDuplicates:true});
   const r=await q.select("id");
   if(r.error||!Array.isArray(r.data))throw Error("gravação de assinatura não confirmada");
   return r.data.length===1;
  },
  async excluir(id,p){
   const r=await escopo(c.from(tabela).delete(),id,p).select("id");
   if(r.error)throw Error("cancelamento não confirmado");
  },
  async autorizado(p){
   const r=await c.rpc("mcp_eventos_autorizado",{p_loja:p.loja,p_usuario:p.usuario,p_credencial:p.credencial});
   return !r.error&&r.data===true;
  }
 };
}
