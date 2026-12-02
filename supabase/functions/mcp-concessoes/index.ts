// Candidata a revisão: nova entrada do lojista. Não publicar antes do SQL homologado.
// A porta Bling é exclusivamente de leitura; o usuário vem de getUser().
import { autenticar, blingLeitura, CORS, json } from "../_shared/conector/edge.ts";
import { dadosSupabase } from "../_shared/conector/dados.ts";
import { auditarIdentidadeBling } from "../_shared/conector/identidade_bling.ts";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const agenteValido=/^(mcp|oauth):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Alvo={produto_id:string;tarefa_id:string;sku:string;nome:string|null;bling_id:string;tipo:string};
const CAMPOS=["campo:peso_kg","campo:dimensoes","codigo:oem"];
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(req.method!=="POST")return json({erro:"Método não permitido."},405);
 if(Number(req.headers.get("content-length")??0)>16000)return json({erro:"Requisição muito grande."},413);
 try{
 const texto=await req.text();if(texto.length>16000)return json({erro:"Requisição muito grande."},413);
 const e=JSON.parse(texto);const s=await autenticar(req,e.loja_id);if(s instanceof Response)return s;
 if(s.papel!=="lojista")return json({erro:"Somente o lojista pode conceder."},403);
 const base={p_loja:s.lojaId,p_usuario:s.userId};
 if(e.acao==="listar"){
   const r=await s.admin.rpc("mcp_concessao_listar",base);
   return r.error||!Array.isArray(r.data)?json({erro:"Consulta não confirmada."},503):json({ok:true,concessoes:r.data});
 }
 if(e.acao==="revogar"){
   if(e.confirmar!==true||!uuid.test(e.concessao_id??""))return json({erro:"Confirme a revogação exata."},400);
   const r=await s.admin.rpc("mcp_concessao_revogar",{...base,p_concessao:e.concessao_id});
   return r.error||r.data?.ok!==true?json({erro:"Revogação não confirmada."},409):json(r.data);
 }
 if(!["previa","confirmar"].includes(e.acao)||typeof e.agente!=="string"||!agenteValido.test(e.agente))return json({erro:"Ação ou agente inválido."},400);
 const ids=e.acao==="previa"?e.produto_ids:Array.isArray(e.tarefas)?e.tarefas.map((x:Alvo)=>x.produto_id):null;
 if(!Array.isArray(ids)||ids.length<1||ids.length>5||new Set(ids).size!==ids.length||!ids.every(x=>typeof x==="string"&&uuid.test(x)))return json({erro:"Selecione de 1 a 5 produtos distintos."},400);
 const p=await s.admin.rpc("mcp_concessao_previa",{...base,p_agente:e.agente,p_produtos:ids});
 if(p.error||p.data?.ok!==true||!Array.isArray(p.data.tarefas)||!Array.isArray(p.data.ignoradas))return json({erro:"Prévia não confirmada; confira a identidade do agente."},409);
 const bling=await blingLeitura(s),dados=dadosSupabase(s.admin,s.lojaId);
 if(!bling)return json({erro:"Leitura viva do Bling indisponível. Nada autorizado."},503);
 const tarefas:Alvo[]=[],ignoradas=[...p.data.ignoradas];
 for(const a of p.data.tarefas as Alvo[]){
  const espelho=await dados.produtoPorSku(a.sku);
  const r=await auditarIdentidadeBling(bling,dados,a.sku);
  const ok=espelho?.id===a.produto_id&&"candidatos" in r&&Array.isArray(r.candidatos)&&r.candidatos.length===1&&r.candidatos[0].id===a.bling_id&&r.candidatos[0].situacao==="A"&&Array.isArray(r.bloqueios)&&r.bloqueios.length===0;
  if(ok)tarefas.push(a);else ignoradas.push({produto_id:a.produto_id,motivo:"identidade_bling_nao_confirmada"});
 }
 if(e.acao==="previa")return json({ok:true,tarefas,ignoradas,gravou:false});
 if(e.confirmar!==true||!Array.isArray(e.campos)||e.campos.length<1||!e.campos.every((v:unknown)=>typeof v==="string"&&CAMPOS.includes(v))||!Number.isInteger(e.limite_dia)||e.limite_dia<1||e.limite_dia>50||![15,30,60].includes(e.minutos))return json({erro:"Confirmação ou escopo inválido."},400);
 // A igualdade de conteúdo é revalidada pela transação SQL (JSONB), não pelo cliente.
 if(ignoradas.length||tarefas.length!==ids.length)return json({erro:"Algum item perdeu elegibilidade. Revise a prévia."},409);
 const r=await s.admin.rpc("mcp_concessao_confirmar",{...base,p_agente:e.agente,p_prev:e.tarefas,p_campos:e.campos,p_limite:e.limite_dia,p_minutos:e.minutos});
 return r.error||r.data?.ok!==true?json({erro:"Autorização não confirmada. Atualize concessões antes de repetir."},409):json(r.data);
 }catch{return json({erro:"Concessão não confirmada. Nenhuma execução presumida."},503);}
});
