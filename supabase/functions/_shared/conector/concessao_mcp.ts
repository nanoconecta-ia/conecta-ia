// Guarda adicional, depois da Policy Engine. Nunca concede permissão por si só.
import {auditarIdentidadeBling,identidadeAtivaParaPesquisa} from "./identidade_bling.ts";
import {fonteMcpValida} from "./fonte_mcp.ts";
import type {ContextoDespacho} from "./despacho.ts";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reservadas=new Set(["conecta.enriquecimento.reivindicar","conecta.enriquecimento.propor","conecta.codigo.propor","conecta.aplicacao.propor","conecta.enriquecimento.concluir"]);
export function validarEntradaConcessao(id:string,entrada:unknown):string|null{
 if(id==="nano.atividade.registrar")return null;
 if(!reservadas.has(id))return "Operação MCP fora do escopo inicial da concessão.";
 const e=entrada&&typeof entrada==="object"?entrada as Record<string,unknown>:{};
 if(typeof e.tarefa_id!=="string"||!uuid.test(e.tarefa_id)||typeof e.produto_id!=="string"||!uuid.test(e.produto_id))return "Informe tarefa_id e produto_id.";
 if(id!=="conecta.enriquecimento.reivindicar"&&(!Number.isInteger(e.tentativa)||Number(e.tentativa)<1||Number(e.tentativa)>3))return "Informe tentativa da reserva.";
 if(id==="conecta.enriquecimento.propor"&&!(["peso_kg","dimensoes","marca_peca","categoria_sugerida","descricao_curta","descricao_longa","seo_titulo","seo_descricao","tags"].includes(String(e.campo))||/^espec:[a-z0-9_]{2,30}$/.test(String(e.campo))))return "Campo fora do escopo técnico.";
 if(id==="conecta.codigo.propor"&&!["oem","fabricante","similar","substituto"].includes(String(e.tipo)))return "Código fora do escopo.";
 if(id==="conecta.aplicacao.propor"){
  if(!["versao_do_veiculo","cruzamento_codigo_oem"].includes(String(e.base))||!["catalogo_fabricante","manual_montadora","cruzamento_codigo_oem"].includes(String(e.fonte_tipo)))return "Aplicação exige versão e fonte primária.";
  if(!["sku","marca_veiculo","modelo","motorizacao","tipo_ano","fonte_data","codigo_conferido"].every(k=>typeof e[k]==="string"&&String(e[k]).trim()))return "Aplicação individual incompleta.";
  if(!fonteMcpValida(e.fonte_url??e.fonte_documento))return "fonte_invalida";
  if(typeof e.confianca!=="number"||!Number.isFinite(e.confianca)||e.confianca<0||e.confianca>1)return "Confiança obrigatória.";
 }
 if(id==="conecta.enriquecimento.propor"||id==="conecta.codigo.propor"){
  if(!fonteMcpValida(e.fonte)||typeof e.confianca!=="number"||!Number.isFinite(e.confianca)||e.confianca<0||e.confianca>1)return "Fonte e confiança obrigatórias.";
 }
 return null;
}
export async function conferirIdentidadeConcessao(id:string,entrada:unknown,c:ContextoDespacho):Promise<string|null>{
 const erro=validarEntradaConcessao(id,entrada);if(erro||id==="nano.atividade.registrar")return erro;
 const e=entrada as {tarefa_id:string;produto_id:string;sku?:string};
 try{
  if(id==="conecta.enriquecimento.concluir"){
   const t=await c.admin.from("enriquecimento_tarefas").select("id").eq("loja_id",c.lojaId).eq("id",e.tarefa_id).eq("produto_id",e.produto_id).maybeSingle();
   return t.error||!t.data?"Tarefa/produto não correspondem.":null;
  }
  if(typeof e.sku!=="string"||!e.sku.trim())return "SKU obrigatório.";
  const lerAtivo=async(sku:string)=>{
   const q=await c.admin.from("produtos").select("id,bling_id,sku,nome,publicado").eq("loja_id",c.lojaId).eq("sku",sku).eq("situacao","A").maybeSingle();
   if(q.error)throw Error("Identidade ambígua");return q.data;
  };
  const p=await lerAtivo(e.sku);
  if(!p||p.id!==e.produto_id)return "Produto não corresponde à identidade no espelho.";
  const r=await auditarIdentidadeBling(c.bling,{produtoPorSku:lerAtivo},e.sku);
  if(!identidadeAtivaParaPesquisa(r,String(p.bling_id)).ok)return "Identidade viva do Bling não confirmada; nenhuma proposta liberada.";
  return null;
 }catch{return "Identidade viva indisponível; nenhuma proposta liberada.";}
}
// O log MCP só recebe IDs válidos e tentativa; evidência e valor permanecem na proposta,
// não no log de ferramenta. Nunca registrar URL, texto livre ou retorno bruto.
export function metadadosAuditoriaMcp(v:unknown){
 const e=v&&typeof v==="object"?v as Record<string,unknown>:{};
 return {tarefa_id:typeof e.tarefa_id==="string"&&uuid.test(e.tarefa_id)?e.tarefa_id:null,produto_id:typeof e.produto_id==="string"&&uuid.test(e.produto_id)?e.produto_id:null,tentativa:typeof e.tentativa==="number"&&Number.isInteger(e.tentativa)&&e.tentativa>=1&&e.tentativa<=3?e.tentativa:null};
}
