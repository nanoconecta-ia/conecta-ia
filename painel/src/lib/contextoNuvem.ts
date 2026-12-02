import {normalizarContexto,type ContextoRecuperavel,type TelaContexto} from "./contextoRecuperavel.ts";
type Retorno={data:unknown;error:unknown};
export type RpcContexto=(fn:string,args:Record<string,unknown>)=>PromiseLike<Retorno>;
export type RevisaoNuvem={revisao:number;contexto:ContextoRecuperavel|null};
export type ResultadoNuvem={ok:true;valor:RevisaoNuvem}|{ok:false;motivo:"conflito"|"indisponivel"};
export function payloadContexto(c:ContextoRecuperavel){
 return {busca:c.busca,filtro:c.filtro,modo:c.modo,lote:c.lote,produtos:[...c.produtos],ficha:c.ficha,tarefas:c.tarefas.map(t=>({produto:t.produto,id:t.id}))};
}
function interpretar(data:unknown,error:unknown):ResultadoNuvem{
 if(error||!data||typeof data!=="object")return {ok:false,motivo:"indisponivel"};
 const d=data as {ok?:unknown;motivo?:unknown;revisao?:unknown;contexto?:unknown};
 if(d.ok===false&&d.motivo==="conflito")return {ok:false,motivo:"conflito"};
 if(d.ok!==true||typeof d.revisao!=="number"||!Number.isSafeInteger(d.revisao)||d.revisao<0)return {ok:false,motivo:"indisponivel"};
 // O servidor decide a expiração; o relógio do aparelho não invalida o contexto recebido.
 const bruto=d.contexto;
 const c=bruto&&typeof bruto==="object"?normalizarContexto({...bruto,salvoEm:Date.now()}):null;
 if(bruto!==null&&!c)return {ok:false,motivo:"indisponivel"};
 return {ok:true,valor:{revisao:d.revisao,contexto:c}};
}
export async function lerNuvem(rpc:RpcContexto,loja:string,tela:TelaContexto):Promise<ResultadoNuvem>{
 try{const r=await rpc("mcp_contexto_dispositivo_ler",{p_loja:loja,p_tela:tela});return interpretar(r.data,r.error);}catch{return {ok:false,motivo:"indisponivel"};}
}
export async function gravarNuvem(rpc:RpcContexto,loja:string,tela:TelaContexto,revisao:number,c:ContextoRecuperavel|null):Promise<ResultadoNuvem>{
 if(!Number.isSafeInteger(revisao)||revisao<0)return {ok:false,motivo:"indisponivel"};
 try{const r=await rpc("mcp_contexto_dispositivo_gravar",{p_loja:loja,p_tela:tela,p_revisao:revisao,p_contexto:c?payloadContexto(c):null});return interpretar(r.data,r.error);}catch{return {ok:false,motivo:"indisponivel"};}
}
