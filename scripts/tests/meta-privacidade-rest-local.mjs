// Contraprova REST local: somente fixtures sintéticas e lista de campos.
// Não consulta banco hospedado, não modifica ACL/RLS nem imprime valores.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";

if(process.env.META_STORAGE_LOCAL!=="1"||!process.env.META_STORAGE_STATUS_FILE)throw Error("Exige stack local descartável.");
const cfg=JSON.parse(await readFile(process.env.META_STORAGE_STATUS_FILE,"utf8"));
const url=new URL(cfg.API_URL??"");
assert.ok(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname)&&url.port==="54321"&&url.pathname==="/"&&!url.username&&!url.password&&!url.search&&!url.hash);
assert.ok(typeof cfg.ANON_KEY==="string"&&typeof cfg.SERVICE_ROLE_KEY==="string");
const {createClient}=createRequire(new URL("../../painel/package.json",import.meta.url))("@supabase/supabase-js");
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(url.origin,cfg.SERVICE_ROLE_KEY,options);
const anon=createClient(url.origin,cfg.ANON_KEY,options);
const loja=randomUUID(),p=randomUUID(),rascunho=randomUUID(),codigo=randomUUID(),aplicacao=randomUUID(),montadora=randomUUID();
const ok=(r,label)=>{if(r.error)throw Error(label+" ("+(r.error.code??"sem código")+")");return r.data};
const falhas=[];
try{
 ok(await admin.from("lojas").insert({id:loja,nome:"META REST sintético",slug:"meta-rest-"+loja,ativa:true}),"fixture loja");
 ok(await admin.from("produtos").insert([
  {id:p,loja_id:loja,bling_id:"META-REST-ATIVO",sku:"META-REST-PUBLICO",nome:"Ficha sintética",situacao:"A",publicado:true,preco:123,estoque:7,campos_customizados:{fixture:true}},
  {id:rascunho,loja_id:loja,bling_id:"META-REST-PRIVADO",sku:"META-REST-PRIVADO",nome:"Rascunho sintético",situacao:"A",publicado:false}
 ]),"fixtures produtos");
 const agora=new Date().toISOString();
 ok(await admin.from("marcas").insert({id:montadora,loja_id:loja,nome:"Marca fixture REST",tipo:"veiculo",status:"aprovado"}),"fixture montadora");
 ok(await admin.from("produto_codigos").insert({id:codigo,loja_id:loja,produto_id:p,tipo:"fabricante",valor:"META-REF",status:"aprovado",fonte:"Fixture sintética",coletado_em:agora,confianca:1}),"fixture código");
 ok(await admin.from("produto_aplicacoes").insert({id:aplicacao,loja_id:loja,produto_id:p,modelo:"Fixture",motorizacao:"Motor sintético",codigo_oem:"META-OEM-FIXTURE",montadora_origem_id:montadora,status:"aprovado",fonte:"Fixture sintética",coletado_em:agora,confianca:1}),"fixture aplicação");
 // Controle positivo: confirmar que o endpoint funciona e a fixture pública é visível.
 // Se a arquitetura migrar para view/RPC pública, atualizar o controle para a rota
 // autorizada e exigir recusa da tabela bruta, sem ignorar a regressão de disponibilidade.
 const visivel=ok(await anon.from("produtos").select("id,nome").eq("id",p),"controle positivo público");
 assert.equal(visivel.length,1,"Fixture pública não encontrada; teste inconclusivo");
 const privado=ok(await anon.from("produtos").select("id").eq("id",rascunho),"controle RLS rascunho");
 if(privado.length!==0)falhas.push("produtos: rascunho visível");
 console.log("META REST: controle positivo do endpoint e controle de rascunho executados");
 const grupos=[
 ["produtos",p,["bling_id","pai_bling_id","categoria_bling_id","campos_customizados","embalagem","versao_origem","preco","estoque"]],
 ["produto_codigos",codigo,["mcp_tarefa_id","mcp_tentativa","mcp_agente"]],
 ["produto_aplicacoes",aplicacao,["mcp_tarefa_id","mcp_tentativa","mcp_agente"]]
 ];
 for(const [tab,id,campos] of grupos){
  const base=ok(await anon.from(tab).select("id").eq("id",id),"controle "+tab);
  assert.equal(base.length,1,"Fixture pública ausente: "+tab);
  for(const campo of campos){
   const r=await anon.from(tab).select(campo).eq("id",id);
   if(!r.error){
    falhas.push(tab+"."+campo+": consulta aceita");
    console.log("P0 REST: "+tab+"."+campo+" consulta anônima aceita");
   }else if(r.error.code!=="42501"){
    falhas.push(tab+"."+campo+": erro diferente de negação de privilégio");
    console.log("META REST: "+tab+"."+campo+" resultado inconclusivo");
   }else{
    console.log("ok META REST: "+tab+"."+campo+" negado por privilégio");
   }
  }
 }
 if(falhas.length)throw Error("Portão P0 REST reprovado: "+falhas.length+" verificações; valores não registrados.");
 console.log("ok META REST: 14 colunas protegidas; controles positivos preservados");
}finally{
 const r=await admin.from("lojas").delete().eq("id",loja);
 if(r.error)throw Error("Limpeza da fixture não confirmada; stack será descartado.");
}
