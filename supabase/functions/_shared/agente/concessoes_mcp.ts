// Adaptador de entrada da Edge existente. Não cria tarefas diretamente.
export const CAMPOS_CONCESSAO = [
 "campo:peso_kg","campo:dimensoes","campo:marca_peca","campo:categoria_sugerida",
 "campo:descricao_curta","campo:descricao_longa","codigo:oem","codigo:fabricante","codigo:cruzado",
 "aplicacao:individual","bula:especificacoes","imagem:url","midia:foto","midia:banner","bula:rascunho",
] as const;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id=(v:unknown):v is string=>typeof v==="string"&&UUID.test(v);
const agente=(v:unknown):v is string=>typeof v==="string"&&/^(mcp|oauth):/.test(v)&&id(v.split(":")[1])&&v.split(":").length===2;
const objeto=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const chaves=(o:Record<string,unknown>,ks:string[])=>Object.keys(o).every(k=>ks.includes(k));
const listaIds=(v:unknown):v is string[]=>Array.isArray(v)&&v.length>=1&&v.length<=20&&v.every(id)&&new Set(v).size===v.length;
export const ehAcaoConcessao=(v:unknown)=>["concessao_previa","concessao_confirmar","concessao_listar","concessao_revogar"].includes(String(v));
type Plano={rpc:string;args:Record<string,unknown>}|{erro:string};
export function planejarConcessao(body:unknown,loja:string,usuarioVerificado:string):Plano{
 const falha={erro:"Parâmetros da concessão inválidos; revise a seleção."};
 if(!objeto(body)||!id(loja)||!id(usuarioVerificado)||body.loja_id!==loja)return falha;
 const base={p_loja:loja,p_usuario:usuarioVerificado};
 const comuns=["loja_id","acao"];
 if(body.acao==="concessao_listar"&&chaves(body,comuns))return {rpc:"mcp_concessao_listar",args:base};
 if(body.acao==="concessao_revogar"&&chaves(body,[...comuns,"concessao_id","confirmar"])&&body.confirmar===true&&id(body.concessao_id))
  return {rpc:"mcp_concessao_revogar",args:{...base,p_concessao:body.concessao_id}};
 if(!agente(body.agente_mcp))return falha;
 if(body.acao==="concessao_previa"&&chaves(body,[...comuns,"agente_mcp","produto_ids"])&&listaIds(body.produto_ids))
  return {rpc:"mcp_concessao_previa",args:{...base,p_agente:body.agente_mcp,p_produtos:body.produto_ids}};
 if(body.acao!=="concessao_confirmar"||!chaves(body,[...comuns,"agente_mcp","previa","campos","limite_dia","minutos","confirmar"])||body.confirmar!==true)return falha;
 const p=body.previa,c=body.campos,n=body.limite_dia,m=body.minutos;
 if(!Array.isArray(p)||p.length<1||p.length>20||!p.every(x=>objeto(x)&&chaves(x,["produto_id","tarefa_id","sku","nome","bling_id","tipo"])&&id(x.produto_id)&&id(x.tarefa_id)&&typeof x.sku==="string"&&x.sku.trim()&&typeof x.bling_id==="string"&&x.bling_id.trim()&&(x.nome===null||typeof x.nome==="string")&&typeof x.tipo==="string"&&/^mcp:cadastro(?::[a-z0-9-]{1,80})?$/.test(x.tipo)))return falha;
 if(new Set(p.map(x=>x.produto_id)).size!==p.length||new Set(p.map(x=>x.tarefa_id)).size!==p.length)return falha;
 if(!Array.isArray(c)||!c.length||c.length>CAMPOS_CONCESSAO.length||new Set(c).size!==c.length||!c.every(x=>typeof x==="string"&&(CAMPOS_CONCESSAO as readonly string[]).includes(x)))return falha;
 if(typeof n!=="number"||!Number.isInteger(n)||n<p.length||n>100||typeof m!=="number"||![15,30,60].includes(m))return falha;
 return {rpc:"mcp_concessao_confirmar",args:{...base,p_agente:body.agente_mcp,p_prev:p,p_campos:c,p_limite:n,p_minutos:m}};
}
