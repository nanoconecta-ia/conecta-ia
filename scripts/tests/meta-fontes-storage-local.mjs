// GoTrue e Storage reais; buckets e bytes exclusivamente sintéticos no CI local.
 // Não implementa upload administrativo, assinatura de URL ou publicação na aplicação.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {randomUUID,createHash} from "node:crypto";
import {downloadOriginalFonte} from "../../supabase/functions/_shared/fontes_download_admin.ts";
import {triarFonteWeb} from "../../supabase/functions/_shared/fontes_web_preflight.ts";
if(process.env.GITHUB_ACTIONS!=="true"||process.env.META_STORAGE_LOCAL!=="1"||!process.env.META_STORAGE_STATUS_FILE)throw Error("somente CI descartável");
const cfg=JSON.parse(await readFile(process.env.META_STORAGE_STATUS_FILE,"utf8"));
const url=new URL(cfg.API_URL);
assert.equal(url.protocol,"http:");assert.ok(["127.0.0.1","localhost"].includes(url.hostname)&&url.port==="54321"&&url.pathname==="/"&&!url.username&&!url.password&&!url.search&&!url.hash);
assert.ok(typeof cfg.ANON_KEY==="string"&&typeof cfg.SERVICE_ROLE_KEY==="string");
const {createClient}=createRequire(new URL("../../painel/package.json",import.meta.url))("@supabase/supabase-js");
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(url.origin,cfg.SERVICE_ROLE_KEY,opts),anon=createClient(url.origin,cfg.ANON_KEY,opts);
const ok=(r,n)=>{if(r.error)throw Error(n+": "+(r.error.code??r.error.statusCode??"erro"));return r.data};
const A=randomUUID(),B=randomUUID(),ativo=randomUUID(),sufixo=randomUUID();
const original="meta-fontes-originais-"+sufixo,web="meta-fontes-web-"+sufixo;
for(const [bucket,mime] of [[original,"application/octet-stream"],[web,"font/woff2"]]){
 ok(await admin.storage.createBucket(bucket,{public:false,fileSizeLimit:5242880,allowedMimeTypes:[mime]}),"bucket sintético privado");
 assert.equal(ok(await admin.storage.getBucket(bucket),"bucket").public,false);
}
ok(await admin.from("lojas").insert([{id:A,nome:"Fonte CI A",slug:"fonte-ci-"+A,ativa:true},{id:B,nome:"Fonte CI B",slug:"fonte-ci-"+B,ativa:true}]),"lojas CI");
async function usuario(loja,papel){
 const email="meta-fonte-"+randomUUID()+"@example.test",password=randomUUID()+"A1!";
 const id=ok(await admin.auth.admin.createUser({email,password,email_confirm:true}),"usuário CI").user.id;
 ok(await admin.from("usuarios_loja").insert({loja_id:loja,user_id:id,papel}),"vínculo CI");
 const cliente=createClient(url.origin,cfg.ANON_KEY,opts);
 ok(await cliente.auth.signInWithPassword({email,password}),"GoTrue CI");return cliente;
}
const owner=await usuario(A,"lojista"),other=await usuario(B,"lojista"),editor=await usuario(A,"editor");
const sha=b=>createHash("sha256").update(b).digest("hex");
const origA=Buffer.from("ORIGINAL SINTETICO A - NAO E UMA FONTE"),origB=Buffer.from("ORIGINAL SINTETICO B - NAO E UMA FONTE");
const derivado=Buffer.alloc(64);derivado.writeUInt32BE(0x774f4632,0);derivado.writeUInt32BE(0x10000,4);derivado.writeUInt32BE(64,8);derivado.writeUInt16BE(1,12);derivado.writeUInt32BE(64,16);derivado.writeUInt32BE(8,20);
assert.equal(triarFonteWeb(origA).ok,false);
assert.equal(triarFonteWeb(derivado).ok,true); // somente cabeçalho; nunca publicar.
const objetos=[
 [original,A+"/"+ativo+"/"+sha(origA)+".bin",origA,"application/octet-stream"],
 [original,B+"/"+ativo+"/"+sha(origB)+".bin",origB,"application/octet-stream"],
 [web,A+"/"+ativo+"/"+sha(derivado)+".woff2",derivado,"font/woff2"]
];
for(const [bucket,path,bytes,mime] of objetos){
 const s=admin.storage.from(bucket);
 ok(await s.upload(path,bytes,{contentType:mime,upsert:false}),"upload real fixture");
 const downloaded=ok(await s.download(path),"download administrativo de fixture");
 assert.equal(sha(Buffer.from(await downloaded.arrayBuffer())),sha(bytes));
 const duplicado=await s.upload(path,Buffer.from("substituicao"),{contentType:mime,upsert:false});
 assert.ok(duplicado.error,"não sobrescrever versão");
 for(const cliente of [anon,owner,other,editor]){
  const bucketClient=cliente.storage.from(bucket);
  const download=await bucketClient.download(path);assert.ok(download.error&&!download.data,"download direto deveria ser negado");
  const sign=await bucketClient.createSignedUrl(path,60);assert.ok(sign.error&&!sign.data?.signedUrl,"URL assinada direta deveria ser negada");
  const list=await bucketClient.list(path.split("/").slice(0,2).join("/"));assert.ok(list.error||list.data?.length===0,"listagem direta deveria ser negada");
  const write=await bucketClient.upload(path,bytes,{contentType:mime,upsert:true});assert.ok(write.error,"upsert direto deveria ser negado");
  const fresh=await bucketClient.upload(path+"-novo",bytes,{contentType:mime,upsert:false});assert.ok(fresh.error,"criação direta deveria ser negada");
 }
 const publico=await fetch(url.origin+"/storage/v1/object/public/"+bucket+"/"+path,{redirect:"error"});
 assert.equal(publico.ok,false,"bucket público indevido");
 const final=ok(await s.download(path),"integridade após recusas");assert.equal(sha(Buffer.from(await final.arrayBuffer())),sha(bytes));
}
console.log("ok META fontes Storage: 3 objetos sintéticos, 2 lojas, buckets privados, hash preservado, 60 recusas diretas e 3 URLs públicas recusadas. Sem licença, sanitização ou publicação real.");
// Prova candidata: GoTrue + Storage + licença e recibo SQL REAIS no mesmo CI.
// Instala exclusivamente as definições da minuta existente, sem expor RPC/REST.
// O processo psql privilegiado é fixture do laboratório, NÃO adaptador de produção.
const db=new URL(cfg.DB_URL);
assert.ok(["postgresql:","postgres:"].includes(db.protocol)&&["127.0.0.1","localhost"].includes(db.hostname)&&db.port==="54322"&&db.pathname==="/postgres"&&!db.search&&!db.hash);
const {execFile}=await import("node:child_process");
const {promisify}=await import("node:util");
const exec=promisify(execFile);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function sql(query,app="meta_fontes_ci"){
 const {stdout}=await exec("psql",["-X","-qAt","-v","ON_ERROR_STOP=1",cfg.DB_URL,"-c",query],{env:{...process.env,PGAPPNAME:app},timeout:15000});
 return stdout.trim();
}
const quote=x=>"'"+String(x).replaceAll("'","''")+"'";
const uid=ok(await owner.auth.getUser(),"GoTrue lojista").user.id;
const minuta=await readFile(new URL("../../docs/conector-ia/porteiro-concessoes/META_TIPOGRAFIA_MANIFESTO_CI.sql",import.meta.url),"utf8");
const inicio="create table private.meta_fonte_visual_ativo(";
const fim="-- Fixtures: dois lojistas";
assert.equal(minuta.split(inicio).length,2);assert.equal(minuta.split(fim).length,2);
const ddl=minuta.slice(minuta.indexOf(inicio),minuta.indexOf(fim));
assert.ok(ddl.includes("create function private.meta_fonte_download_registrar("));
await sql("begin; "+ddl+" commit;");
const negado=randomUUID();
await sql("insert into private.meta_fonte_visual_ativo(loja_id,id,original_sha256,bytes_original,licenca_download_original,referencia_licenca,registrado_por) values "+
 [ [A,ativo,sha(origA),origA.length,true,"LICENCA SINTETICA CI",uid],[A,negado,sha(origA),origA.length,false,"SEM LICENCA CI",uid] ].map(v=>"("+v.map((x,i)=>i===3?String(x):i===4?String(x):quote(x)).join(",")+")").join(","));
let leitura=0;
const receipt=()=>sql("select count(*) from public.auditoria where loja_id="+quote(A)+" and acao='fonte_visual.download_original_autorizado' and depois->>'ativo_id'="+quote(ativo));
const revogar="insert into private.meta_fonte_visual_revogacao(loja_id,ativo_id,revogado_por,motivo) values("+[A,ativo,uid,"Revogacao CI"].map(quote).join(",")+")";
function portas(cliente,{antesDecisao=async()=>{},app="meta_fontes_decisao_ci"}={}){
 let lido=null;
 return {
  sessao:async()=>{const r=await cliente.auth.getUser();return r.error||!r.data?.user?null:{userId:r.data.user.id};},
  acesso:async(user,l,id)=>{
   const r=await sql("set role service_role; select jsonb_build_object('lojaId',a.loja_id,'ativoId',a.id,'sha256',a.original_sha256,'bytes',a.bytes_original,'lojaAtiva',lo.ativa,'lojista',u.papel='lojista','licencaDownloadOriginal',a.licenca_download_original,'revogado',exists(select 1 from private.meta_fonte_visual_revogacao r where r.loja_id=a.loja_id and r.ativo_id=a.id)) from private.meta_fonte_visual_ativo a join public.lojas lo on lo.id=a.loja_id join public.usuarios_loja u on u.loja_id=a.loja_id and u.user_id="+quote(user)+" where a.loja_id="+quote(l)+" and a.id="+quote(id));
   return r?JSON.parse(r):null;
  },
  lerOriginal:async(path,limite)=>{
   leitura++;
   // Ler via endpoint privado, limitar bytes antes de acumular o corpo.
   const resp=await fetch(url.origin+"/storage/v1/object/authenticated/"+original+"/"+path,{headers:{Authorization:"Bearer "+cfg.SERVICE_ROLE_KEY,apikey:cfg.SERVICE_ROLE_KEY},redirect:"error"});
   if(!resp.ok||!resp.body)return null;
   const reader=resp.body.getReader(),bytes=new Uint8Array(limite);let n=0;
   try{
    for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.byteLength>limite){await reader.cancel();return null;}bytes.set(value,n);n+=value.byteLength;}
   }finally{reader.releaseLock();}
   if(n!==limite)return null;
   lido={path,n,hash:sha(bytes)};return bytes;
  },
  auditar:async e=>{
   if(!lido||lido.hash!==e.sha256||lido.path!==e.lojaId+"/"+e.ativoId+"/"+e.sha256+".bin")return false;
   await antesDecisao();
   // psql -c encerra a transação antes de resolver: não entregar bytes sem commit.
   return await sql("set role service_role; select private.meta_fonte_download_registrar("+[e.userId,e.lojaId,e.ativoId,e.sha256].map(quote).join(",")+","+lido.n+")",app)==="t";
  }
 };
}
async function recusa(cliente,id,status,opcoes){
 const r=await downloadOriginalFonte(A,id,portas(cliente,opcoes));
 assert.equal(r.status,status);assert.equal((await r.arrayBuffer()).byteLength,0);
}
for(const cliente of [anon,other,editor])await recusa(cliente,ativo,cliente===anon?401:404);
await recusa(owner,negado,404);assert.equal(leitura,0);assert.equal(await receipt(),"0");
const autorizado=await downloadOriginalFonte(A,ativo,portas(owner));
assert.equal(autorizado.status,200);assert.equal(sha(Buffer.from(await autorizado.arrayBuffer())),sha(origA));assert.equal(autorizado.headers.get("cache-control"),"no-store, private");assert.equal(leitura,1);assert.equal(await receipt(),"1");
assert.equal(await sql("select count(*) from public.auditoria where loja_id="+quote(A)+" and user_id="+quote(uid)+" and acao='fonte_visual.download_original_autorizado' and depois=jsonb_build_object('ativo_id',"+quote(ativo)+"::uuid,'sha256',"+quote(sha(origA))+"::text,'bytes',"+origA.length+")"),"1");
// Falha REAL de escrita no PostgreSQL, exclusiva deste ativo sintético.
await sql("create function private.meta_ci_falha_auditoria_fonte() returns trigger language plpgsql set search_path='' as $$ begin if new.acao='fonte_visual.download_original_autorizado' and new.depois->>'ativo_id'="+quote(ativo)+" then raise exception 'falha de auditoria CI';end if;return new;end $$; create trigger meta_ci_falha_auditoria_fonte before insert on public.auditoria for each row execute function private.meta_ci_falha_auditoria_fonte()");
try{await recusa(owner,ativo,503);assert.equal(await receipt(),"1");}
finally{await sql("drop trigger meta_ci_falha_auditoria_fonte on public.auditoria; drop function private.meta_ci_falha_auditoria_fonte()");}
// Sessões independentes: revogação obtém a trava primeiro e a decisão aguarda.
// O teste exige observação da espera por lock; não aceita uma mera sequência.
let revogacao,decisao,observou=false;
const appR="meta_fontes_revogacao_"+sufixo,appD="meta_fontes_decisao_"+sufixo;
async function observar(pred,ms){
 const ate=Date.now()+ms;
 while(Date.now()<ate){if(await sql("select exists(select 1 from pg_stat_activity where "+pred+")")==="t")return true;await pause(30);}
 return false;
}
const r=await downloadOriginalFonte(A,ativo,portas(owner,{
 app:appD,
 antesDecisao:async()=>{
  revogacao=sql("begin; "+revogar+"; select pg_sleep(2); commit;",appR);
  // Vincular handler imediatamente para evitar rejeição não tratada.
  revogacao.catch(()=>{});
  assert.ok(await observar("application_name="+quote(appR)+" and wait_event='PgSleep'",1500),"revogação não adquiriu trava");
  decisao=observar("application_name="+quote(appD)+" and cardinality(pg_blocking_pids(pid))>0",1800);
  decisao.catch(()=>{});
 }
}));
assert.ok(revogacao&&decisao,"corrida não executada");
try{observou=await decisao;}finally{await revogacao;}
assert.ok(observou,"decisão não observada aguardando trava");
assert.equal(r.status,503);assert.equal((await r.arrayBuffer()).byteLength,0);assert.equal(await receipt(),"1");
const antes=leitura;await recusa(owner,ativo,404);assert.equal(leitura,antes);
console.log("ok META download integrado: GoTrue, Storage limitado, licença SQL, recibo persistente, falha de auditoria real e revogação concorrente com espera observada. LICENÇAS SINTÉTICAS; SEM ROTA OU DEPLOY.");
// O stack inteiro é descartado pelo workflow; nenhum DDL chega à produção.
