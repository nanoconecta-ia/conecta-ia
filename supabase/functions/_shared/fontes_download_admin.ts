// Contrato candidato de download administrativo, sem rota HTTP instalada.
 // Portas de sessão, autorização, licença e auditoria devem ser implementadas no servidor.
 // Nunca aceitar dados de autorização ou paths de Storage fornecidos pelo navegador.
export type AcessoFonte={lojaId:string;ativoId:string;sha256:string;bytes:number;lojaAtiva:boolean;lojista:boolean;licencaDownloadOriginal:boolean;revogado:boolean};
export type PortasDownloadFonte={
 sessao:()=>Promise<{userId:string}|null>;
 acesso:(userId:string,lojaId:string,ativoId:string)=>Promise<AcessoFonte|null>;
 lerOriginal:(path:string,limite:number)=>Promise<Uint8Array|null>;
 auditar:(evento:{userId:string;lojaId:string;ativoId:string;sha256:string;evento:"download_original_autorizado"})=>Promise<boolean>;
};
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const LIMITE=5*1024*1024;
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
function negar(status:number){return new Response(null,{status,headers});}
function elegivel(a:AcessoFonte|null,l:string,id:string):a is AcessoFonte{
 return !!a&&a.lojaId===l&&a.ativoId===id&&a.lojaAtiva===true&&a.lojista===true&&a.licencaDownloadOriginal===true&&a.revogado===false&&/^[0-9a-f]{64}$/.test(a.sha256)&&Number.isInteger(a.bytes)&&a.bytes>0&&a.bytes<=LIMITE;
}
export async function downloadOriginalFonte(lojaId:unknown,ativoId:unknown,portas:PortasDownloadFonte):Promise<Response>{
 if(!uuid(lojaId)||!uuid(ativoId))return negar(400);
 try{
  const s=await portas.sessao();
  if(!s||!uuid(s.userId))return negar(401);
  const a=await portas.acesso(s.userId,lojaId,ativoId);
  // Não distinguir ativo inexistente de ativo fora da autorização.
  if(!elegivel(a,lojaId,ativoId))return negar(404);
  // Copiar o snapshot de autorização antes de qualquer await posterior.
  const hash=a.sha256,n=a.bytes;
  const path=lojaId+"/"+ativoId+"/"+hash+".bin";
  const dados=await portas.lerOriginal(path,n);
  if(!(dados instanceof Uint8Array)||dados.byteLength!==n)return negar(503);
  const bytes=new Uint8Array(dados);
  const calculado=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  if(calculado!==hash)return negar(503);
  // Reconsultar a autoridade antes de liberar bytes; não confiar no snapshot anterior.
  const atual=await portas.sessao();
  if(atual?.userId!==s.userId)return negar(401);
  const b=await portas.acesso(s.userId,lojaId,ativoId);
  if(!elegivel(b,lojaId,ativoId)||b.sha256!==hash||b.bytes!==n)return negar(404);
  if(await portas.auditar({userId:s.userId,lojaId,ativoId,sha256:hash,evento:"download_original_autorizado"})!==true)return negar(503);
  return new Response(bytes,{status:200,headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="fonte-'+ativoId+'.bin"',"Content-Length":String(n)}});
 }catch{return negar(503);}
}
