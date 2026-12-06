// GoTrue e Storage reais; buckets e bytes exclusivamente sintéticos no CI local.
 // Não implementa upload administrativo, assinatura de URL ou publicação na aplicação.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {randomUUID,createHash} from "node:crypto";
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
// Preservar objetos e usuários até stop --no-backup do workflow descartável.
