// Prova de Storage REAL + PostgREST + GoTrue em stack Supabase local descartável.
// Execute somente com status gerado pelo próprio CLI, sem credenciais hospedadas.
// O verificador de bytes é fixture controlada; a rede externa não faz parte deste teste.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {randomUUID,createHash} from "node:crypto";
import {adminPropostaMcp} from "../../supabase/functions/_shared/agente/fila_plugin_mcp.ts";
import {anexarMidiaMcp} from "../../supabase/functions/_shared/conector/midias_mcp.ts";

if(process.env.META_STORAGE_LOCAL!=="1"||!process.env.META_STORAGE_STATUS_FILE)throw Error("Exige stack descartável explicitamente autorizado.");
const cfg=JSON.parse(await readFile(process.env.META_STORAGE_STATUS_FILE,"utf8"));
const url=new URL(cfg.API_URL??"");
assert.equal(url.protocol,"http:");
assert.ok(["127.0.0.1","localhost"].includes(url.hostname)&&url.port==="54321"&&url.pathname==="/"&&!url.username&&!url.password&&!url.search&&!url.hash,"API deve ser loopback do stack local");
assert.ok(typeof cfg.ANON_KEY==="string"&&typeof cfg.SERVICE_ROLE_KEY==="string","CLI não retornou chaves locais.");
const {createClient}=createRequire(new URL("../../painel/package.json",import.meta.url))("@supabase/supabase-js");
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(url.origin,cfg.SERVICE_ROLE_KEY,opts);
const anon=createClient(url.origin,cfg.ANON_KEY,opts);
const ok=(r,n)=>{if(r.error)throw Error(n+": falhou ("+(r.error.code??r.error.statusCode??"sem código")+")");return r.data};
const l=randomUUID(),outra=randomUUID(),p=randomUUID(),hist=randomUUID(),k=randomUUID(),t=randomUUID(),sku="META-STORAGE-"+randomUUID();
const dono="mcp:"+k, usuarios=[], caminhos=new Set();
const bucket="agente-anexos";
const bytes=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lP0AAAAASUVORK5CYII=","base64");
const sha=createHash("sha256").update(bytes).digest("hex");
const info={sha256:sha,bytes:bytes.length,mime:"image/png",largura_px:1,altura_px:1,url_final:"https://example.invalid/original.png",avisos:[]};
let fase="inicio", limpeza=[], preservarHistorico=false;
async function usuario(papel,loja){
 const email="meta-"+randomUUID()+"@example.test",password=randomUUID()+"A1!";
 const u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true}),"criar usuário sintético").user.id;
 usuarios.push(u);
 ok(await admin.from("usuarios_loja").insert({loja_id:loja,user_id:u,papel}),"vínculo local");
 const cliente=createClient(url.origin,cfg.ANON_KEY,opts);
 ok(await cliente.auth.signInWithPassword({email,password}),"login GoTrue local");
 return {u,cliente};
}
async function semPreview(cliente,path,label){
 const r=await cliente.storage.from(bucket).createSignedUrl(path,120);
 assert.ok(r.error&&!r.data?.signedUrl,label+": emissão de URL deveria ser negada");
}
try{
 fase="preparacao";
 const b=ok(await admin.storage.getBucket(bucket),"bucket real");
 assert.equal(b.public,false);
 ok(await admin.from("lojas").insert([{id:l,nome:"META Storage local",slug:"meta-storage-"+l,ativa:true},{id:outra,nome:"META outra local",slug:"meta-outra-"+outra,ativa:true}]),"lojas sintéticas");
 const owner=await usuario("lojista",l), outsider=await usuario("lojista",outra), editor=await usuario("editor",l);
 ok(await admin.from("produtos").insert([{id:p,loja_id:l,bling_id:"META-STORAGE-ATIVO",sku,nome:"Fixture",situacao:"A",publicado:false},{id:hist,loja_id:l,bling_id:"META-STORAGE-HIST",sku,nome:"Histórico",situacao:"E",publicado:false}]),"identidade e histórico");
 ok(await admin.from("loja_mcp_chaves").insert({id:k,loja_id:l,nome:"Fixture local",hash_chave:createHash("sha256").update(k).digest("hex"),escopos:["propor"],criada_por:owner.u,expira_em:new Date(Date.now()+3600000).toISOString()}),"credencial local");
 ok(await admin.from("enriquecimento_tarefas").insert({id:t,loja_id:l,produto_id:p,tipo:"mcp:cadastro",mcp_agente_autorizado:dono,mcp_autorizado_por:owner.u,mcp_autorizado_em:new Date().toISOString()}),"tarefa local");
 // A tarefa legada é insuficiente depois do P2. Provar recusa antes do consentimento.
 const argsReserva={p_loja:l,p_dono:dono,p_tarefa:t,p_produto:p,p_sku:sku};
 const legado=ok(await admin.rpc("mcp_reservar_tarefa_individual",argsReserva),"contraprova sem concessão");
 assert.equal(legado.ok,undefined);
 assert.match(legado.erro,/Concessão específica ausente/);
 const previa=ok(await admin.rpc("mcp_concessao_previa",{p_loja:l,p_usuario:owner.u,p_agente:dono,p_produtos:[p]}),"prévia real P2");
 assert.equal(previa.ok,true);assert.equal(previa.tarefas.length,1);assert.equal(previa.ignoradas.length,0);
 assert.equal(previa.tarefas[0].tarefa_id,t);assert.equal(previa.tarefas[0].produto_id,p);
 // RPCs de concessão não são uma superfície diretamente acessível ao navegador.
 for(const cliente of [anon,outsider.cliente,editor.cliente,owner.cliente]){
  const negada=await cliente.rpc("mcp_concessao_confirmar",{p_loja:l,p_usuario:owner.u,p_agente:dono,p_prev:previa.tarefas,p_campos:["midia:foto","midia:banner"],p_limite:1,p_minutos:15});
  assert.ok(negada.error,"concessão direta sem service_role deve ser recusada");
 }
 // A partir da confirmação, inclusive se a resposta se perder, o histórico
 // fica no stack descartável. Não apagar concessões/lojas para satisfazer cleanup.
 preservarHistorico=true;
 const concessao=ok(await admin.rpc("mcp_concessao_confirmar",{p_loja:l,p_usuario:owner.u,p_agente:dono,p_prev:previa.tarefas,p_campos:["midia:foto","midia:banner"],p_limite:1,p_minutos:15}),"concessão explícita de mídia");
 assert.equal(concessao.ok,true);assert.ok(concessao.concessao_id);
 const reserva=ok(await admin.rpc("mcp_reservar_tarefa_individual",argsReserva),"reserva local com concessão");
 assert.equal(reserva.ok,true);assert.equal(reserva.tentativa,1);
 const e={sku,produto_id:p,bling_id:"META-STORAGE-ATIVO",tarefa_id:t,tentativa:1,origem:"Fixture sintética",file:{download_url:"https://example.invalid/fixture?sig=nao-registrar",file_id:"file_fixture",mime_type:"image/png"}};
 let pausar=false;
 const base={from:n=>admin.from(n),rpc:async(fn,args)=>{
   if(fn==="mcp_propor_reserva"&&pausar){pausar=false;ok(await admin.from("produto_automacao").upsert({loja_id:l,produto_id:p,pausado:true},{onConflict:"produto_id"}),"pausa tardia real")}
   return admin.rpc(fn,args);
 }};
 const storage={getBucket:id=>admin.storage.getBucket(id),from:n=>{
  const s=admin.storage.from(n);
  return {upload:async(path,body,o)=>{caminhos.add(path);return s.upload(path,body,o)},remove:paths=>s.remove(paths)}
 }};
 const propor=async(args,finalidade)=>anexarMidiaMcp({lojaId:l,userId:owner.u,admin:Object.assign(adminPropostaMcp(base,l,dono,args,true,finalidade==="banner"?"midia:banner":"midia:foto"),{storage})},args,finalidade,{},async(_url,op)=>{op.capturarBytes?.(new Uint8Array(bytes));return {ok:true,imagem:info}});
 fase="upload-real";
 const f=await propor(e,"foto_produto");assert.equal(f.ok,true,"foto não persistiu");
 const banner=await propor({...e,modo:"institucional",titulo:"Banner fixture"},"banner");assert.equal(banner.ok,true,"banner não persistiu");
 const rows=ok(await admin.from("conecta_midia_pendentes").select("id,loja_id,produto_id,criado_por,storage_bucket,storage_path,status,mcp_tarefa_id,mcp_tentativa,mcp_agente,sha256").eq("loja_id",l),"linhas privadas");
 assert.equal(rows.length,2);
 for(const r of rows){
  assert.equal(r.produto_id,p);assert.equal(r.criado_por,owner.u);assert.equal(r.storage_bucket,bucket);assert.equal(r.status,"a_confirmar");assert.equal(r.mcp_tarefa_id,t);assert.equal(r.mcp_tentativa,1);assert.equal(r.mcp_agente,dono);assert.equal(r.sha256,sha);
  const original=ok(await admin.storage.from(bucket).download(r.storage_path),"download real");
  assert.equal(createHash("sha256").update(Buffer.from(await original.arrayBuffer())).digest("hex"),sha);
  fase="isolamento-storage";
  await semPreview(anon,r.storage_path,"anon");await semPreview(outsider.cliente,r.storage_path,"outra loja");await semPreview(editor.cliente,r.storage_path,"editor");
  const signed=ok(await owner.cliente.storage.from(bucket).createSignedUrl(r.storage_path,120),"preview lojista");
  const link=new URL(signed.signedUrl);assert.equal(link.origin,url.origin);
  const response=await fetch(link,{redirect:"error"});assert.equal(response.ok,true);assert.equal(createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex"),sha);
  const publico=await fetch(url.origin+"/storage/v1/object/public/"+bucket+"/"+r.storage_path,{redirect:"error"});assert.equal(publico.ok,false,"URL pública não deveria funcionar");
  const visiveis=ok(await outsider.cliente.from("conecta_midia_pendentes").select("id").eq("id",r.id),"RLS outra loja");assert.equal(visiveis.length,0);
  const aprov=await editor.cliente.rpc("conecta_midia_decidir",{p_loja:l,p_midia:r.id,p_acao:"aprovar",p_criado_em:new Date().toISOString(),p_confirmou_direitos:true});
  assert.ok(aprov.error,"editor não decide");
 }
 console.log("ok META Storage: arquivos reais, hashes, fila privada, lojista autorizado, anon/editor/outra loja recusados");
 fase="compensacao";
 pausar=true;const recusada=await propor(e,"foto_produto");assert.ok(recusada.erro&&!recusada.reconciliacao_pendente,"recusa explícita deve compensar");
 const list=ok(await admin.storage.from(bucket).list("mcp-midias/"+l),"lista privada real");assert.equal(list.length,2);
 const pendentes=ok(await admin.from("conecta_midia_pendentes").select("id").eq("loja_id",l),"contagem final");assert.equal(pendentes.length,2);
 assert.equal((await propor({...e,produto_id:hist},"foto_produto")).ok,undefined);
 console.log("ok META Storage: pausa tardia compensa objeto real sem alterar rascunhos");
 fase="conclusao";
 ok(await admin.from("produto_automacao").upsert({loja_id:l,produto_id:p,pausado:false},{onConflict:"produto_id"}),"despausar fixture");
 const fim=ok(await admin.rpc("mcp_concluir_reserva",{p_loja:l,p_dono:dono,p_tarefa:t,p_tentativa:1,p_resultado:"propostas"}),"conclusão");
 assert.equal(fim.ok,true);assert.equal(fim.propostas_registradas,2);assert.equal(fim.cadastro_homologado,false);
 console.log("ok META Storage: conclusão conta exatamente dois rascunhos, sem homologar cadastro");
}catch(e){console.error("FALHOU META Storage na fase "+fase);throw e}
finally{
 // O workflow sempre descarta o stack local com stop --no-backup.
 // Preservar íntegro o histórico autorizado; não contornar RESTRICT.
 if(preservarHistorico){
  console.log("META Storage: histórico preservado até descarte integral do stack local");
 }else{
  // Limpar apenas IDs/caminhos sintéticos desta execução. O job sempre descarta o stack.
 if(caminhos.size){const r=await admin.storage.from(bucket).remove([...caminhos]);if(r.error)limpeza.push("objetos")}
 const r=await admin.from("conecta_midia_pendentes").delete().eq("loja_id",l);if(r.error)limpeza.push("midia");
 const lojas=await admin.from("lojas").delete().in("id",[l,outra]);if(lojas.error)limpeza.push("lojas");
 for(const u of usuarios){const r=await admin.auth.admin.deleteUser(u);if(r.error)limpeza.push("usuarios")}
 if(limpeza.length)throw Error("Limpeza local não confirmada: "+limpeza.join(","));
 }
}
