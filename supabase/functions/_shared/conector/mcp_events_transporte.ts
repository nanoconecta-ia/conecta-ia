// Transporte de webhook do servidor, independente de qualquer LLM.
// Piloto fail-closed: hosts explícitos da configuração do servidor, DNS IPv4 público,
 // conexão TLS com IP fixado via lookup. Sem proxy, redirecionamento ou URL arbitrária.
import {request} from "node:https";
import {lookup} from "node:dns/promises";
import {isIP} from "node:net";
const MAX_RESPOSTA = 8192;
const MAX_REQUISICAO = 262144;
const TEMPO = 8000;
export function ipv4Publico(ip:string):boolean{
 if(isIP(ip)!==4)return false;
 const [a,b,c]=ip.split(".").map(Number);
 return !(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
export function urlCallback(raw:string,hosts:ReadonlySet<string>):URL|null{
 try{
  const u=new URL(raw);
  if(u.protocol!=="https:"||u.username||u.password||u.hash||(u.port&&u.port!=="443")||!hosts.has(u.hostname)||isIP(u.hostname)||u.hostname.endsWith(".")||!u.hostname.includes("."))return null;
  return u;
 }catch{return null;}
}
export function transporteEventos(hosts:ReadonlySet<string>){
 return {
  urlPermitida:(url:string)=>!!urlCallback(url,hosts),
  async post(raw:string,body:string,headers:Record<string,string>):Promise<{status:number;body:string}>{
   const u=urlCallback(raw,hosts);
   if(!u||new TextEncoder().encode(body).length>MAX_REQUISICAO)throw Error("callback recusado");
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),TEMPO);
   try {
    // DNS tem prazo também. Não faz fetch posterior por hostname (evita rebinding).
    const ips=await Promise.race([lookup(u.hostname,{all:true,family:4}),new Promise<never>((_,reject)=>ctrl.signal.addEventListener("abort",()=>reject(Error("timeout")),{once:true}))]);
    if(!ips.length||ips.some(x=>x.family!==4||!ipv4Publico(x.address)))throw Error("DNS não público ou não suportado");
    const ip=ips[0].address;
    return await new Promise((resolve,reject)=>{
     const req=request({protocol:"https:",hostname:u.hostname,port:443,path:u.pathname+u.search,method:"POST",servername:u.hostname,rejectUnauthorized:true,agent:false,family:4,signal:ctrl.signal,headers:{...headers,"content-length":String(new TextEncoder().encode(body).length)},
       // Node/Deno compat: sempre entrega IP previamente validado, preservando SNI e verificação TLS.
       lookup:(_host,opts,cb)=>{if(typeof opts==="object"&&opts.all)(cb as any)(null,[{address:ip,family:4}]);else cb(null,ip,4);}
     },res=>{
       const status=res.statusCode??0;
       if(status>=300&&status<400){res.destroy();resolve({status,body:""});return;}
       const chunks:Uint8Array[]=[];let n=0;
       res.on("data",(b:Uint8Array)=>{n+=b.length;if(n>MAX_RESPOSTA){res.destroy(Error("resposta grande"));return;}chunks.push(b);});
       res.on("error",reject);
       res.on("end",()=>{const total=new Uint8Array(n);let p=0;for(const x of chunks){total.set(x,p);p+=x.length;}resolve({status,body:new TextDecoder().decode(total)});});
     });
     req.on("error",reject);req.end(body);
    });
   }finally{clearTimeout(timer);}
  }
 };
}
