// Candidato experimental #576, somente servidor. Não ligar a Edge/cron antes das RPCs,
// guard, revisão de todos os escritores e homologação. Sem fallback para escrita direta.
import type {RpcServidor} from "./porta_supabase.ts";
import type {Reserva} from "./rodada_sync.ts";
import {sincronizarComReserva,type LeituraBling} from "./sync_protegido.ts";
import {aplicarEvento,type EventoPendente,type PortasWebhook} from "../bling_webhook.ts";
import {mapearProduto,resumirExcluido,type LinhaProduto} from "../bling_sync.ts";
import {sincronizarEspelhoCadastro} from "../conector/sync_cadastro_confirmado.ts";
import type {ClienteDados} from "../conector/dados.ts";
import type {PortaBling} from "../conector/porta_bling.ts";
import type {ItemExecucao} from "../conector/executor.ts";

const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const campos=["loja_id","bling_id","sku","nome","preco","estoque","situacao","categoria_bling_id","marca","gtin","gtin_tributario","descricao_curta","descricao_complementar","peso_kg","largura_cm","altura_cm","profundidade_cm","unidade","condicao","formato","pai_bling_id","volumes","sincronizado_em"] as const;
const fence=(r:Reserva)=>({p_loja:r.loja,p_execucao:r.execucao,p_geracao:r.geracao});
async function rpc(admin:RpcServidor,nome:string,args:Record<string,unknown>){
 const r=await admin.rpc(nome,args);if(r.error)throw Error("RPC protegida não confirmada: "+nome);return r.data;
}
export type ResultadoEscritor<T>={estado:"executado";resultado:T}|{estado:"ocupado"|"desabilitado"|"execucao_encerrada"|"reconciliar"};
/** Reserva antes de ler o ERP, mesma autoridade para os três escritores. Não reexecuta
 * uma mutação ambígua. Se a liberação não é confirmada, o chamador retém a fila. */
export async function comReservaEspelho<T>(admin:RpcServidor,loja:string,execucao:string,executar:(r:Reserva)=>Promise<T>):Promise<ResultadoEscritor<T>>{
 if(!uuid(loja)||!uuid(execucao))throw Error("identidade inválida");
 let d:unknown;
 try{d=await rpc(admin,"nano_lifecycle_reservar",{p_loja:loja,p_execucao:execucao,p_segundos:180})}catch{return {estado:"reconciliar"}}
 if(!d||typeof d!=="object"||Array.isArray(d))return {estado:"reconciliar"};
 const x=d as {estado?:unknown;geracao?:unknown};
 if(x.estado==="ocupado"||x.estado==="desabilitado"||x.estado==="execucao_encerrada")return {estado:x.estado};
 if(x.estado!=="reservado"||typeof x.geracao!=="number"||!Number.isSafeInteger(x.geracao)||x.geracao<=0)return {estado:"reconciliar"};
 const reserva={loja,execucao,geracao:x.geracao};
 let resultado:T;
 try{resultado=await executar(reserva)}catch{
   // Resultado de escrita potencialmente ambíguo: não liberar nem repetir às cegas.
   return {estado:"reconciliar"};
 }
 try{if(await rpc(admin,"nano_lifecycle_encerrar_reserva",fence(reserva))!==true)return {estado:"reconciliar"}}
 catch{return {estado:"reconciliar"}}
 return {estado:"executado",resultado};
}
export function varrerEspelhoProtegido(admin:RpcServidor,loja:string,execucao:string,origem:LeituraBling,orcamentoMs=100_000){
 return comReservaEspelho(admin,loja,execucao,r=>sincronizarComReserva(admin,origem,r,orcamentoMs));
}
type LeituraWebhook=Pick<PortasWebhook,"detalhe"|"existente"|"agora">;
export function aplicarWebhookProtegido(admin:RpcServidor,loja:string,execucao:string,ev:EventoPendente,origem:LeituraWebhook){
 return comReservaEspelho(admin,loja,execucao,async reserva=>{
  const id=Number(ev.bling_id);
  if(!Number.isSafeInteger(id)||id<=0||String(id)!==ev.bling_id)throw Error("evento sem ID inequívoco");
  const detalhe=async (i:number)=>{
   if(i!==id)throw Error("ID fora do evento");
   const d=await origem.detalhe(i);
   if(d===null||d==="erro")return d;
   if(d.id!==i||!["A","I","E"].includes(d.situacao))throw Error("detalhe contraditório");
   return d;
  };
  const existente=async (i:string)=>{
   if(i!==ev.bling_id)throw Error("ID fora do evento");
   const e=await origem.existente(i);
   if(e&&(e.bling_id!==i||e.loja_id!==undefined&&e.loja_id!==loja))throw Error("espelho fora do escopo");
   return e;
  };
  const gravar=async(l:LinhaProduto)=>{
   if(l.loja_id!==loja||l.bling_id!==ev.bling_id||!["A","I","E"].includes(l.situacao??""))throw Error("linha fora do evento");
   const n=await rpc(admin,"nano_lifecycle_gravar_espelho",{...fence(reserva),p_linhas:[Object.fromEntries(campos.map(k=>[k,l[k]??null]))]});
   if(n!==1)throw Error("webhook não confirmado");
  };
  return aplicarEvento(loja,ev,{detalhe,existente,gravar,agora:()=>origem.agora(),
   async marcarExcluido(i,agora){
    // Reconsultar a origem: evento antigo não é autoridade para excluir um ativo.
    const d=await detalhe(id);
    if(d==="erro"||d&&d.situacao!=="E")throw Error("exclusão não confirmada");
    const anterior=await existente(i);
    if(!anterior&&!d)throw Error("histórico inexistente; não inventar cadastro");
    await gravar(d?mapearProduto(loja,{id,idProdutoPai:d.idProdutoPai},d,agora):resumirExcluido(loja,{id},anterior,agora));
   }});
 });
}
/** Mantém validações de estado, operação, campos, leitura real e readback do caminho original.
 * RPC CAS experimental deve validar fence e comparar snapshot NA MESMA transação. */
export function cadastroEspelhoProtegido(admin:RpcServidor,loja:string,execucao:string,bling:PortaBling|undefined,db:ClienteDados,item:ItemExecucao,estado:string){
 if(estado!=="confirmada"||item.operacao!=="bling.produtos.alterar"||!item.produto_id||!item.alvo||!bling||bling.simulado)return Promise.resolve({estado:"reconciliar"} as const);
 return comReservaEspelho(admin,loja,execucao,async r=>{
 let incerto=false;
 const resultado=await sincronizarEspelhoCadastro(bling,db,loja,item,estado,async(antes,patch)=>{
  if(antes.loja_id!==loja||antes.id!==item.produto_id||String(antes.bling_id)!==item.alvo||antes.situacao!=="A")throw Error("CAS fora do escopo");
  const esperado=Object.fromEntries(["sincronizado_em",...Object.keys(patch)].map(k=>[k,antes[k]??null]));
  try{
   const confirmado=await rpc(admin,"nano_lifecycle_cadastro_cas",{...fence(r),p_produto:item.produto_id,p_bling_id:item.alvo,p_sku:antes.sku,p_antes:esperado,p_patch:patch});
   if(typeof confirmado!=="boolean")throw Error("resposta CAS ambígua");
   return confirmado;
  }catch(e){incerto=true;throw e}
 });
 if(incerto||resultado.espelho_gravado&&!resultado.sincronizado)throw Error("CAS requer reconciliação");
 return resultado;
 });
}
