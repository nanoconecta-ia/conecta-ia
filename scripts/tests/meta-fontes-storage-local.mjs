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
const {execFile,spawn}=await import("node:child_process");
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
function portas(cliente,{antesDecisao=async()=>{},app="meta_fontes_decisao_ci",executarDecisao=sql}={}){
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
   return await executarDecisao("set role service_role; select private.meta_fonte_download_registrar("+[e.userId,e.lojaId,e.ativoId,e.sha256].map(quote).join(",")+","+lido.n+")",app)==="t";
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

// Concorrência inversa: a decisão adquire a trava primeiro, mas a resposta
// não pode sair enquanto a transação de auditoria estiver aberta.
// Uma nova identidade evita apagar ou reativar o ativo revogado anteriormente.
const inverso=randomUUID(),hashI=sha(origA),pathI=A+"/"+inverso+"/"+hashI+".bin";
ok(await admin.storage.from(original).upload(pathI,origA,{contentType:"application/octet-stream",upsert:false}),"fixture inversa");
await sql("insert into private.meta_fonte_visual_ativo(loja_id,id,original_sha256,bytes_original,licenca_download_original,referencia_licenca,registrado_por) values("+[A,inverso,hashI].map(quote).join(",")+","+origA.length+",true,"+quote("LICENCA SINTETICA INVERSA")+","+quote(uid)+")");
const receiptI=()=>sql("select count(*) from public.auditoria where loja_id="+quote(A)+" and acao='fonte_visual.download_original_autorizado' and depois->>'ativo_id'="+quote(inverso));
const revogarI="insert into private.meta_fonte_visual_revogacao(loja_id,ativo_id,revogado_por,motivo) values("+[A,inverso,uid,"Revogacao inversa CI"].map(quote).join(",")+")";
const appDI="meta_fontes_di_"+sufixo,appRI="meta_fontes_ri_"+sufixo;
// psql interativo: barreira explícita após a decisão SQL, sem depender de
// pg_sleep para liberar a transação. Não imprimir credenciais ou stderr.
function decisaoControlada(query,app){
 const p=spawn("psql",["-X","-qAt","-v","ON_ERROR_STOP=1",cfg.DB_URL],{env:{...process.env,PGAPPNAME:app},stdio:["pipe","pipe","pipe"]});
 const pronto=Promise.withResolvers(),fim=Promise.withResolvers();
 pronto.promise.catch(()=>{});fim.promise.catch(()=>{});
 let saida="",escolha=null;
 const marcador="META_DECISAO_PENDENTE";
 const timeout=setTimeout(()=>{p.kill("SIGKILL");pronto.reject(Error("timeout decisão CI"));fim.reject(Error("timeout decisão CI"));},15000);
 p.stderr.resume();
 p.stdout.on("data",chunk=>{
  saida+=chunk.toString();
  if(saida.split(/\r?\n/).includes(marcador))pronto.resolve();
 });
 p.on("error",()=>{clearTimeout(timeout);pronto.reject(Error("psql CI indisponível"));fim.reject(Error("psql CI indisponível"));});
 p.stdin.on("error",()=>{pronto.reject(Error("stdin psql CI"));fim.reject(Error("stdin psql CI"));p.kill();});
 p.on("close",code=>{
  clearTimeout(timeout);
  pronto.reject(Error("psql encerrou antes da barreira"));
  const linhas=saida.trim().split(/\r?\n/);
  if(code===0&&escolha!==null&&linhas.length===2&&linhas[0]==="t"&&linhas[1]===marcador)fim.resolve(escolha?"t":"f");
  else fim.reject(Error("transação CI sem confirmação esperada"));
 });
 p.stdin.write("begin;\n"+query+";\n\\echo "+marcador+"\n");
 return {pronto:pronto.promise,fim:fim.promise,finalizar(commit){assert.equal(escolha,null);escolha=commit;p.stdin.end((commit?"commit;":"rollback;")+"\n\\q\n");},encerrar(){if(escolha===null)p.kill();}};
}
async function iniciarControlada(){
 const controle=Promise.withResolvers();
 let respondeu=false;
 const resposta=downloadOriginalFonte(A,inverso,portas(owner,{
  app:appDI,
  executarDecisao:(query,app)=>{
   const t=decisaoControlada(query,app);
   controle.resolve(t);
   return t.fim;
  }
 })).then(r=>{respondeu=true;return r;});
 // Falhar explicitamente se a resposta vier sem chegar à decisão SQL.
 let timer;
 try{
  const t=await Promise.race([controle.promise,resposta.then(()=>{throw Error("download não atingiu decisão SQL");}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("timeout barreira CI")),12000);})]);
  return {t,resposta,respondeu:()=>respondeu};
 }finally{clearTimeout(timer);}
}
// Contraprova: a decisão pode ter inserido um recibo dentro da transação,
// mas rollback não confirma a auditoria, e nenhum byte pode ser devolvido.
const rollbackI=await iniciarControlada();
try{
 await rollbackI.t.pronto;
 assert.equal(rollbackI.respondeu(),false);
 assert.equal(await receiptI(),"0","recibo não confirmado vazou");
 rollbackI.t.finalizar(false);
 const falhou=await rollbackI.resposta;
 assert.equal(falhou.status,503);assert.equal((await falhou.arrayBuffer()).byteLength,0);assert.equal(await receiptI(),"0");
}finally{rollbackI.t.encerrar();}
// Agora a autorização obtém o lock primeiro; a revogação deve realmente
// esperar por ESSA conexão, e não apenas por qualquer outro lock.
const corridaI=await iniciarControlada();
let revI;
try{
 await corridaI.t.pronto;
 assert.equal(corridaI.respondeu(),false);
 assert.equal(await receiptI(),"0");
 revI=sql(revogarI,appRI);revI.catch(()=>{});
 assert.ok(await observar("application_name="+quote(appRI)+" and exists(select 1 from pg_stat_activity d where d.application_name="+quote(appDI)+" and d.pid=any(pg_blocking_pids(pg_stat_activity.pid)))",1500),"revogação não aguardou a decisão");
 assert.equal(corridaI.respondeu(),false,"resposta saiu antes do commit");
 corridaI.t.finalizar(true);
 const autorizadoI=await corridaI.resposta;
 assert.equal(autorizadoI.status,200);
 assert.equal(sha(Buffer.from(await autorizadoI.arrayBuffer())),hashI);
 assert.equal(autorizadoI.headers.get("cache-control"),"no-store, private");
 await revI;
 assert.equal(await receiptI(),"1");
 const antesI=leitura;await recusa(owner,inverso,404);assert.equal(leitura,antesI);
}finally{
 corridaI.t.encerrar();
 if(revI)await revI.catch(()=>{});
}
console.log("ok META concorrência inversa: rollback sem recibo/bytes; autorização primeiro, revogação aguardou a mesma conexão; resposta após commit e nova tentativa recusada. SEM GARANTIA DE RECUPERAR BYTES JÁ ENTREGUES.");


// Upload administrativo: GoTrue, Storage e SQL reais, apenas licenças/bytes sintéticos.
// A conexão privilegiada é uma fixture de CI; nenhum writer é concedido à aplicação.
const {receberOriginalFonte}=await import("../../supabase/functions/_shared/fontes_upload_admin.ts");
const uploadDDL=await readFile(new URL("../../docs/conector-ia/porteiro-concessoes/META_TIPOGRAFIA_UPLOAD_CI.sql",import.meta.url),"utf8");
await sql("set meta.fontes_ci='descartavel'; "+uploadDDL);
const licU=randomUUID(),licR=randomUUID(),licN=randomUUID(),docU=sha(Buffer.from("DOCUMENTO SINTETICO CI"));
await sql("insert into private.meta_fonte_recebimento_licenca(loja_id,id,documento_sha256,receber_original,registrado_por) values "+[[licU,true],[licR,true],[licN,false]].map(([l,v])=>"("+[A,l,docU].map(quote).join(",")+","+v+","+quote(uid)+")").join(","));
const revogarU=lic=>"insert into private.meta_fonte_recebimento_revogacao(loja_id,licenca_id,revogado_por) values("+[A,lic,uid].map(quote).join(",")+")";
const bytesU=n=>{const b=Buffer.alloc(32);b.writeUInt32BE(0x00010000);b.writeUInt16BE(1,4);b[31]=n;return b;};
const corpoU=b=>new ReadableStream({start(c){c.enqueue(new Uint8Array(b));c.close();}});
const argsU=r=>[r.userId,r.lojaId,r.ativoId,r.licencaId,r.documentoSha256,r.sha256].map(quote).join(",")+","+r.bytes+","+quote(r.formato);
const filtroU=b=>"loja_id="+quote(A)+" and original_sha256="+quote(sha(b));
const estadoU=async b=>JSON.parse(await sql("select jsonb_build_object('reservas',(select count(*) from private.meta_fonte_upload_reserva r where "+filtroU(b)+"),'quarentena',(select count(*) from private.meta_fonte_upload_quarentena q join private.meta_fonte_upload_reserva r using(loja_id,ativo_id) where r.loja_id="+quote(A)+" and r.original_sha256="+quote(sha(b))+"),'recibos',(select count(*) from public.auditoria where loja_id="+quote(A)+" and acao in ('fonte_visual.upload_reservado','fonte_visual.upload_quarentena') and depois->>'sha256'="+quote(sha(b))+"))"));
let escritasU=0;
function portasU(cliente,{aposGuardar=async()=>{},antesConfirmar=async()=>{},guardar=true}={}){
 let ultimo=null;
 const p={
  sessao:async()=>{const r=await cliente.auth.getUser();return r.error||!r.data?.user?null:{userId:r.data.user.id};},
  acesso:async(u,l,i)=>{
   const r=await sql("select jsonb_build_object('lojaId',x.loja_id,'lojaAtiva',lo.ativa,'lojista',ul.papel='lojista','licencaId',x.id,'documentoSha256',x.documento_sha256,'receberOriginal',x.receber_original,'revogada',exists(select 1 from private.meta_fonte_recebimento_revogacao rr where rr.loja_id=x.loja_id and rr.licenca_id=x.id)) from private.meta_fonte_recebimento_licenca x join public.lojas lo on lo.id=x.loja_id join public.usuarios_loja ul on ul.loja_id=x.loja_id and ul.user_id="+quote(u)+" where x.loja_id="+quote(l)+" and x.id="+quote(i));
   return r?JSON.parse(r):null;
  },
  reservar:async r=>{ultimo=r;return sql("select private.meta_fonte_upload_reservar("+argsU(r)+")");},
  guardarOriginal:async(r,b)=>{
   assert.equal(await sql("select count(*) from private.meta_fonte_upload_reserva where loja_id="+quote(r.lojaId)+" and ativo_id="+quote(r.ativoId)),"1","reserva não confirmada");
   if(!guardar)return false;
   escritasU++;
   const up=await admin.storage.from(original).upload(r.path,b,{contentType:"application/octet-stream",upsert:false});
   if(up.error)return false;
   await aposGuardar(r);
   return true;
  },
  verificarOriginal:async r=>{const b=await portas(cliente).lerOriginal(r.path,r.bytes);return b instanceof Uint8Array&&b.length===r.bytes&&sha(b)===r.sha256;},
  confirmarQuarentena:async r=>{await antesConfirmar(r);return await sql("select private.meta_fonte_upload_confirmar("+argsU(r)+")")==="t";}
 };
 return {p,ultimo:()=>ultimo};
}
async function uploadU(cliente,lic,b,opcoes){
 const f=portasU(cliente,opcoes);
 const r=await receberOriginalFonte(A,lic,b.length,corpoU(b),f.p);
 return {r,ultimo:f.ultimo()};
}
for(const [cliente,lic,status] of [[anon,licU,401],[other,licU,404],[editor,licU,404],[owner,licN,404]]){
 const b=bytesU(1),{r}=await uploadU(cliente,lic,b);
 assert.equal(r.status,status);assert.equal((await r.arrayBuffer()).byteLength,0);
 assert.deepEqual(await estadoU(b),{reservas:0,quarentena:0,recibos:0});
}
assert.equal(escritasU,0);
const bu=bytesU(2),su=await uploadU(owner,licU,bu);
assert.equal(su.r.status,202);const ju=await su.r.json();
assert.equal(ju.estado,"quarentena");assert.equal(ju.sha256,sha(bu));assert.equal(ju.ativoId,su.ultimo.ativoId);
assert.deepEqual(await estadoU(bu),{reservas:1,quarentena:1,recibos:2});
assert.equal(await sql("select count(*) from private.meta_fonte_visual_ativo where loja_id="+quote(A)+" and id="+quote(ju.ativoId)),"0","quarentena não pode virar ativo aprovado");
assert.equal((await owner.storage.from(original).download(su.ultimo.path)).data,null);
assert.equal((await uploadU(owner,licU,bu)).r.status,409);assert.equal(escritasU,1);
// Interrupção antes do Storage deixa intenção persistente, sem confirmação.
const bi=bytesU(3),si=await uploadU(owner,licU,bi,{guardar:false});
assert.equal(si.r.status,503);assert.deepEqual(await estadoU(bi),{reservas:1,quarentena:0,recibos:1});
assert.equal((await admin.storage.from(original).download(si.ultimo.path)).data,null);
assert.equal((await uploadU(owner,licU,bi)).r.status,409);
// Revogação entre upload e confirmação: preservar original privado para reconciliação.
const br=bytesU(4),sr=await uploadU(owner,licR,br,{aposGuardar:async()=>{await sql(revogarU(licR));}});
assert.equal(sr.r.status,503);assert.deepEqual(await estadoU(br),{reservas:1,quarentena:0,recibos:1});
assert.equal(sha(Buffer.from(await ok(await admin.storage.from(original).download(sr.ultimo.path),"original revogado").arrayBuffer())),sha(br));
// Falha SQL real de auditoria: reserva e confirmação são transações independentes.
const bf=bytesU(5),bc=bytesU(6);
await sql("create function private.meta_ci_falha_upload() returns trigger language plpgsql set search_path='' as $ begin if new.loja_id="+quote(A)+"::uuid and ((new.acao='fonte_visual.upload_reservado' and new.depois->>'sha256'="+quote(sha(bf))+") or (new.acao='fonte_visual.upload_quarentena' and new.depois->>'sha256'="+quote(sha(bc))+")) then raise exception 'falha auditoria upload CI';end if;return new;end $;create trigger meta_ci_falha_upload before insert on public.auditoria for each row execute function private.meta_ci_falha_upload()");
try{
 const n=escritasU;
 const sf=await uploadU(owner,licU,bf);assert.equal(sf.r.status,503);assert.equal(escritasU,n);assert.deepEqual(await estadoU(bf),{reservas:0,quarentena:0,recibos:0});
 const sc=await uploadU(owner,licU,bc);assert.equal(sc.r.status,503);assert.deepEqual(await estadoU(bc),{reservas:1,quarentena:0,recibos:1});
 assert.equal(sha(Buffer.from(await ok(await admin.storage.from(original).download(sc.ultimo.path),"original pendente").arrayBuffer())),sha(bc));
}finally{await sql("drop trigger meta_ci_falha_upload on public.auditoria;drop function private.meta_ci_falha_upload()");}
// ACL: nenhum escritor/leitor novo de tabela ou RPC foi concedido aos clientes.
for(const role of ["anon","authenticated","service_role"]){
 for(const t of ["meta_fonte_recebimento_licenca","meta_fonte_recebimento_revogacao","meta_fonte_upload_reserva","meta_fonte_upload_quarentena"]){
  assert.equal(await sql("select has_table_privilege("+quote(role)+","+quote("private."+t)+",'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')"),"f");
 }
 assert.equal(await sql("select has_function_privilege("+quote(role)+",'private.meta_fonte_upload_reservar(uuid,uuid,uuid,uuid,text,text,integer,text)','EXECUTE')"),"f");
 assert.equal(await sql("select has_function_privilege("+quote(role)+",'private.meta_fonte_upload_confirmar(uuid,uuid,uuid,uuid,text,text,integer,text)','EXECUTE')"),"f");
}
console.log("ok META upload integrado: GoTrue, Storage privado, licença SQL, reserva/quarentena persistentes, duplicidade, interrupção, revogação tardia e falhas reais de auditoria; sem ativo aprovado ou novas permissões. FIXTURES SINTÉTICAS.");

// O stack inteiro é descartado pelo workflow; nenhum DDL chega à produção.
