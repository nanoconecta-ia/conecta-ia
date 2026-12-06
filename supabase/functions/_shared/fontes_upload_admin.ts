// Contrato candidato de recebimento em quarentena; SEM rota ou writer instalado.
// O backend deve derivar usuário/loja da autoridade existente, nunca do payload.
// Uma reserva durável precede o Storage; resultado incerto exige reconciliação,
// nunca apagar/sobrescrever o original às cegas. Não aprova licença nem publica.
const LIMITE=5*1024*1024;
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const hashValido=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
export type AutoridadeUploadFonte={lojaId:string;lojaAtiva:boolean;lojista:boolean;licencaId:string;documentoSha256:string;receberOriginal:boolean;revogada:boolean};
export type ReservaFonte={userId:string;lojaId:string;ativoId:string;licencaId:string;documentoSha256:string;sha256:string;bytes:number;formato:"ttf"|"otf"|"woff2";path:string};
export type PortasUploadFonte={
 sessao:()=>Promise<{userId:string}|null>;
 acesso:(userId:string,lojaId:string,licencaId:string)=>Promise<AutoridadeUploadFonte|null>;
 // Atomicidade: verificar autoridade atual, licença e unicidade; gravar intenção e auditoria.
 reservar:(r:ReservaFonte)=>Promise<"reservada"|"recusada"|"conflito">;
 // Exclusivamente bucket privado fixo no servidor, upsert:false; não usar URL assinada.
 guardarOriginal:(r:ReservaFonte,bytes:Uint8Array)=>Promise<boolean>;
 // Releitura limitada + hash/quantidade exatos do objeto efetivamente armazenado.
 verificarOriginal:(r:ReservaFonte)=>Promise<boolean>;
 // Atomicidade: revalidar autoridade/licença e transitar intenção para quarentena,
 // com recibo canônico durável; só retornar true após commit confirmado.
 confirmarQuarentena:(r:ReservaFonte)=>Promise<boolean>;
};
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const negar=(status:number)=>new Response(null,{status,headers});
function elegivel(a:AutoridadeUploadFonte|null,l:string,id:string):a is AutoridadeUploadFonte{
 return !!a&&a.lojaId===l&&a.licencaId===id&&a.lojaAtiva===true&&a.lojista===true&&a.receberOriginal===true&&a.revogada===false&&hashValido(a.documentoSha256);
}
function formato(b:Uint8Array):ReservaFonte["formato"]|null{
 if(b.length<12)return null;
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),v=d.getUint32(0);
 if(v===0x00010000||v===0x4f54544f){
  const n=d.getUint16(4);
  if(n<1||n>128||12+16*n>b.length)return null;
  return v===0x00010000?"ttf":"otf";
 }
 if(v===0x774f4632&&b.length>=51&&d.getUint32(8)===b.length&&d.getUint16(12)>0&&d.getUint16(12)<=128&&d.getUint16(14)===0)return "woff2";
 return null; // não confundir triagem de assinatura com sanitização.
}
async function lerLimitado(body:ReadableStream<Uint8Array>,n:number):Promise<Uint8Array|null>{
 const reader=body.getReader(),out=new Uint8Array(n);let offset=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if(!(value instanceof Uint8Array)||offset+value.byteLength>n){await reader.cancel();return null;}
   out.set(value,offset);offset+=value.byteLength;
  }
  return offset===n?out:null;
 }finally{reader.releaseLock();}
}
export async function receberOriginalFonte(lojaId:unknown,licencaId:unknown,bytesDeclarados:unknown,body:ReadableStream<Uint8Array>|null,p:PortasUploadFonte):Promise<Response>{
 if(!uuid(lojaId)||!uuid(licencaId)||typeof bytesDeclarados!=="number"||!Number.isInteger(bytesDeclarados)||bytesDeclarados<1)return negar(400);
 if(bytesDeclarados>LIMITE)return negar(413);
 if(!body)return negar(400);
 try{
  const s=await p.sessao();if(!s||!uuid(s.userId))return negar(401);
  const a=await p.acesso(s.userId,lojaId,licencaId);if(!elegivel(a,lojaId,licencaId))return negar(404);
  const documentoSha256=a.documentoSha256;
  const bytes=await lerLimitado(body,bytesDeclarados);if(!bytes)return negar(400);
  const tipo=formato(bytes);if(!tipo)return negar(415);
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  const atual=await p.sessao();if(atual?.userId!==s.userId)return negar(401);
  const b=await p.acesso(s.userId,lojaId,licencaId);if(!elegivel(b,lojaId,licencaId)||b.documentoSha256!==documentoSha256)return negar(404);
  const ativoId=crypto.randomUUID(),r:ReservaFonte=Object.freeze({userId:s.userId,lojaId,ativoId,licencaId,documentoSha256,sha256,bytes:bytes.length,formato:tipo,path:lojaId+"/"+ativoId+"/"+sha256+".bin"});
  const reserva=await p.reservar(r);
  if(reserva==="recusada")return negar(404);
  if(reserva==="conflito")return negar(409);
  if(reserva!=="reservada")return negar(503);
  // Qualquer erro após a reserva mantém intenção para reconciliar; sem compensação cega.
  if(await p.guardarOriginal(r,new Uint8Array(bytes))!==true)return negar(503);
  if(await p.verificarOriginal(r)!==true)return negar(503);
  const final=await p.sessao();if(final?.userId!==s.userId)return negar(401);
  if(await p.confirmarQuarentena(r)!==true)return negar(503);
  return new Response(JSON.stringify({ativoId,estado:"quarentena",sha256,bytes:bytes.length}),{status:202,headers:{...headers,"Content-Type":"application/json"}});
 }catch{return negar(503);}
}
