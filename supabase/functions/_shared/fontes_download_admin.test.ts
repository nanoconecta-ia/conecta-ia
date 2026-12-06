import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {downloadOriginalFonte,type AcessoFonte,type PortasDownloadFonte} from "./fontes_download_admin.ts";
const id=(n:number)=>"fa667000-0000-0000-0000-"+String(n).padStart(12,"0");
const l=id(1),a=id(2),u=id(3),data=new TextEncoder().encode("fixture sem fonte proprietária");
const hash=createHash("sha256").update(data).digest("hex");
const acesso:AcessoFonte={lojaId:l,ativoId:a,sha256:hash,bytes:data.length,lojaAtiva:true,lojista:true,licencaDownloadOriginal:true,revogado:false};
function fixture(alteracao:Partial<PortasDownloadFonte>={}){
 const eventos:unknown[]=[];let leituras=0,consultas=0;
 const portas:PortasDownloadFonte={sessao:async()=>({userId:u}),acesso:async(uid,lid,aid)=>{assert.deepEqual([uid,lid,aid],[u,l,a]);consultas++;return {...acesso};},lerOriginal:async(path,n)=>{assert.equal(path,l+"/"+a+"/"+hash+".bin");assert.equal(n,data.length);leituras++;return data;},auditar:async e=>{eventos.push(e);return true},...alteracao};
 return {portas,eventos,contagem:()=>[leituras,consultas]};
}
test("META download original: sessão, licença, hash, auditoria e resposta sem cache",async()=>{
 const f=fixture();const r=await downloadOriginalFonte(l,a,f.portas);
 assert.equal(r.status,200);assert.deepEqual(new Uint8Array(await r.arrayBuffer()),data);
 assert.equal(r.headers.get("cache-control"),"no-store, private");assert.equal(r.headers.get("content-type"),"application/octet-stream");assert.match(r.headers.get("content-disposition")??"",/^attachment;/);
 assert.equal(r.headers.get("location"),null);assert.deepEqual(f.contagem(),[1,2]);assert.deepEqual(f.eventos,[{userId:u,lojaId:l,ativoId:a,sha256:hash,evento:"download_original_autorizado"}]);
});
test("META download original: bloqueios antes de Storage e auditoria",async()=>{
 const f0=fixture({sessao:async()=>null});assert.equal((await downloadOriginalFonte(l,a,f0.portas)).status,401);assert.deepEqual(f0.contagem(),[0,0]);
 assert.equal((await downloadOriginalFonte(l,"../outro",f0.portas)).status,400);
 for(const delta of [{lojaId:id(4)},{ativoId:id(4)},{lojaAtiva:false},{lojista:false},{licencaDownloadOriginal:false},{revogado:true},{sha256:"../arquivo"},{bytes:5242881}]){
  const f=fixture({acesso:async()=>({...acesso,...delta})});const r=await downloadOriginalFonte(l,a,f.portas);
  assert.equal(r.status,404);assert.equal((await r.arrayBuffer()).byteLength,0);assert.equal(f.contagem()[0],0);assert.equal(f.eventos.length,0);
 }
});
test("META download original: hash divergente, revogação tardia, sessão perdida e falha de auditoria",async()=>{
 let consultas=0,sessoes=0;
 const casos=[
  [fixture({lerOriginal:async()=>new Uint8Array(data.length)}),503],
  [fixture({acesso:async()=>({...acesso,revogado:++consultas>1})}),404],
  [fixture({sessao:async()=>++sessoes===1?{userId:u}:null}),401],
  [fixture({auditar:async()=>false}),503],
  [fixture({auditar:async()=>{throw Error("privado")}}),503]
 ] as const;
 for(const [f,status] of casos){const r=await downloadOriginalFonte(l,a,f.portas);assert.equal(r.status,status);assert.equal((await r.arrayBuffer()).byteLength,0);assert.equal(f.eventos.length,0);}
});
