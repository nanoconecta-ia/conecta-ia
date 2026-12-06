import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {receberOriginalFonte,type AutoridadeUploadFonte,type PortasUploadFonte,type ReservaFonte} from "./fontes_upload_admin.ts";
const id=(n:number)=>"fa667000-0000-0000-0000-"+String(n).padStart(12,"0");
const loja=id(1),user=id(2),licenca=id(3);
const documento="a".repeat(64);
// Cabeçalho sintético apenas, não é uma fonte válida nem licença comercial.
const data=new Uint8Array(32);const dv=new DataView(data.buffer);dv.setUint32(0,0x00010000);dv.setUint16(4,1);
const hash=createHash("sha256").update(data).digest("hex");
const autoridade:AutoridadeUploadFonte={lojaId:loja,lojaAtiva:true,lojista:true,licencaId:licenca,documentoSha256:documento,receberOriginal:true,revogada:false};
const stream=(b=data)=>new ReadableStream<Uint8Array>({start(c){c.enqueue(b.slice());c.close();}});
function fixture(delta:Partial<PortasUploadFonte>={}){
 const eventos:string[]=[];let reserva:ReservaFonte|null=null;
 const p:PortasUploadFonte={
  sessao:async()=>{eventos.push("sessao");return {userId:user};},
  acesso:async(u,l,i)=>{assert.deepEqual([u,l,i],[user,loja,licenca]);eventos.push("acesso");return {...autoridade};},
  reservar:async r=>{eventos.push("reserva");reserva=r;assert.equal(r.path,loja+"/"+r.ativoId+"/"+hash+".bin");assert.equal(r.sha256,hash);assert.equal(r.documentoSha256,documento);return "reservada";},
  guardarOriginal:async(r,b)=>{eventos.push("storage");assert.equal(r,reserva);assert.deepEqual(b,data);return true;},
  verificarOriginal:async r=>{eventos.push("integridade");assert.equal(r,reserva);return true;},
  confirmarQuarentena:async r=>{eventos.push("commit");assert.equal(r,reserva);return true;},
  ...delta
 };
 return {p,eventos,reserva:()=>reserva};
}
const executar=(f:ReturnType<typeof fixture>,b=stream(),n=data.length)=>receberOriginalFonte(loja,licenca,n,b,f.p);
test("META upload: reserva durável antes de Storage, integridade e quarentena só após commit",async()=>{
 const f=fixture();const r=await executar(f);
 assert.equal(r.status,202);assert.deepEqual(f.eventos,["sessao","acesso","sessao","acesso","reserva","storage","integridade","sessao","commit"]);
 assert.equal(r.headers.get("cache-control"),"no-store, private");
 const result=await r.json();assert.deepEqual(result,{ativoId:f.reserva()?.ativoId,estado:"quarentena",sha256:hash,bytes:data.length});
 assert.equal(JSON.stringify(result).includes(documento),false);
});
test("META upload: recusas antes de consumir corpo ou escrever Storage",async()=>{
 let reads=0;
 const b=()=>new ReadableStream<Uint8Array>({pull(c){reads++;c.enqueue(data);c.close();}},{highWaterMark:0});
 for(const [delta,status] of [
  [{sessao:async()=>null},401],
  ...[{lojaId:id(4)},{licencaId:id(4)},{lojaAtiva:false},{lojista:false},{receberOriginal:false},{revogada:true},{documentoSha256:"invalido"}].map(d=>[{acesso:async()=>({...autoridade,...d})},404])
 ] as [Partial<PortasUploadFonte>,number][]){
  const f=fixture(delta);const r=await executar(f,b());assert.equal(r.status,status);assert.equal((await r.arrayBuffer()).byteLength,0);assert.equal(f.eventos.includes("reserva"),false);
 }
 assert.equal(reads,0);
 const f=fixture();assert.equal((await executar(f,b(),5242881)).status,413);assert.equal(reads,0);assert.deepEqual(f.eventos,[]);
 assert.equal((await receberOriginalFonte("../outra",licenca,data.length,b(),f.p)).status,400);
});
test("META upload: stream excedente, truncado e assinatura inválida sem reserva",async()=>{
 for(const [bytes,n,status] of [[data,12,400],[data,33,400],[new Uint8Array(32),32,415]] as const){
  const f=fixture();assert.equal((await executar(f,stream(bytes),n)).status,status);assert.equal(f.eventos.includes("reserva"),false);
 }
});
test("META upload: revogação tardia e documento alterado impedem reserva",async()=>{
 for(const d of [{revogada:true},{documentoSha256:"b".repeat(64)}]){
  let calls=0;const f=fixture({acesso:async()=>({...autoridade,...(++calls===2?d:{})})});
  assert.equal((await executar(f)).status,404);assert.equal(f.eventos.includes("reserva"),false);
 }
});
test("META upload: reserva recusada/conflitante impede escrita; falhas posteriores não confirmam",async()=>{
 for(const [delta,status,proibido] of [
  [{reservar:async()=>"recusada"},404,"storage"],
  [{reservar:async()=>"conflito"},409,"storage"],
  [{reservar:async()=>{throw Error("privado");}},503,"storage"],
  [{guardarOriginal:async()=>false},503,"integridade"],
  [{verificarOriginal:async()=>false},503,"commit"],
  [{confirmarQuarentena:async()=>false},503,"commit"],
  [{confirmarQuarentena:async()=>{throw Error("privado");}},503,"commit"]
 ] as [Partial<PortasUploadFonte>,number,string][]){
  const f=fixture(delta);const r=await executar(f);assert.equal(r.status,status);assert.equal((await r.arrayBuffer()).byteLength,0);assert.equal(f.eventos.includes(proibido),false);
 }
 let sessoes=0;const f=fixture({sessao:async()=>++sessoes<3?{userId:user}:null});
 assert.equal((await executar(f)).status,401);assert.equal(f.eventos.includes("storage"),true);assert.equal(f.eventos.includes("commit"),false);
});
