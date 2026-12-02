// Guarda adicional, depois da Policy Engine. Nunca concede permissão por si só.
import {auditarIdentidadeBling} from "./identidade_bling.ts";
import type {ContextoDespacho} from "./despacho.ts";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reservadas=new Set(["conecta.enriquecimento.reivindicar","conecta.enriquecimento.propor","conecta.codigo.propor","conecta.enriquecimento.concluir"]);
export function validarEntradaConcessao(id:string,entrada:unknown):string|null{
 if(!reservadas.has(id))return "Operação MCP fora do escopo inicial da concessão.";
 const e=entrada&&typeof entrada==="object"?entrada as Record<string,unknown>:{};
 if(typeof e.tarefa_id!=="string"||!uuid.test(e.tarefa_id)||typeof e.produto_id!=="string"||!uuid.test(e.produto_id))return "Informe tarefa_id e produto_id.";
 if(id!=="conecta.enriquecimento.reivindicar"&&(!Number.isInteger(e.tentativa)||Number(e.tentativa)<1||Number(e.tentativa)>3))return "Informe tentativa da reserva.";
 if(id==="conecta.enriquecimento.propor"&&e.campo!=="peso_kg"&&e.campo!=="dimensoes")return "Campo fora do escopo inicial.";
 if(id==="conecta.codigo.propor"&&e.tipo!=="oem")return "Somente OEM candidato; cruzamentos dependem de homologação.";
 if(id==="conecta.enriquecimento.propor"||id==="conecta.codigo.propor"){
  if(typeof e.fonte!=="string"||!e.fonte.trim()||typeof e.confianca!=="number"||!Number.isFinite(e.confianca)||e.confianca<0||e.confianca>1)return "Fonte e confiança obrigatórias.";
 }
 return null;
}
export async function conferirIdentidadeConcessao(id:string,entrada:unknown,c:ContextoDespacho):Promise<string|null>{
 const erro=validarEntradaConcessao(id,entrada);if(erro)return erro;
 const e=entrada as {tarefa_id:string;produto_id:string;sku?:string};
 try{
  if(id==="conecta.enriquecimento.concluir"){
   const t=await c.admin.from("enriquecimento_tarefas").select("id").eq("loja_id",c.lojaId).eq("id",e.tarefa_id).eq("produto_id",e.produto_id).maybeSingle();
   return t.error||!t.data?"Tarefa/produto não correspondem.":null;
  }
  if(typeof e.sku!=="string"||!e.sku.trim())return "SKU obrigatório.";
  const p=await c.dados.produtoPorSku(e.sku);
  if(!p||p.id!==e.produto_id)return "Produto não corresponde à identidade no espelho.";
  const r=await auditarIdentidadeBling(c.bling,c.dados,e.sku);
  if(!("candidatos" in r)||!Array.isArray(r.candidatos)||r.candidatos.length!==1||r.candidatos[0].id!==String(p.bling_id)||r.candidatos[0].situacao!=="A"||!Array.isArray(r.bloqueios)||r.bloqueios.length)return "Identidade viva do Bling não confirmada; nenhuma proposta liberada.";
  return null;
 }catch{return "Identidade viva indisponível; nenhuma proposta liberada.";}
}
// O log MCP só recebe IDs válidos e tentativa; evidência e valor permanecem na proposta,
// não no log de ferramenta. Nunca registrar URL, texto livre ou retorno bruto.
export function metadadosAuditoriaMcp(v:unknown){
 const e=v&&typeof v==="object"?v as Record<string,unknown>:{};
 return {tarefa_id:typeof e.tarefa_id==="string"&&uuid.test(e.tarefa_id)?e.tarefa_id:null,produto_id:typeof e.produto_id==="string"&&uuid.test(e.produto_id)?e.produto_id:null,tentativa:typeof e.tentativa==="number"&&Number.isInteger(e.tentativa)&&e.tentativa>=1&&e.tentativa<=3?e.tentativa:null};
}
