// Perfil contextual R05: somente cores validadas, nunca CSS/URL/HTML do banco.
export type PerfilVisual = {tipo:"marca"|"montadora";nome:string;accent:string;deep:string;soft:string};
const hex=(v:unknown):v is string=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
export function luminancia(c:string):number {
 const rgb=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
}
export function contraste(a:string,b:string):number{
 const x=luminancia(a),y=luminancia(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
export function perfisPublicos(entrada:unknown):PerfilVisual[]{
 if(!Array.isArray(entrada))return [];
 const out:PerfilVisual[]=[];
 for(const v of entrada.slice(0,50)){
  if(!v||typeof v!=="object")continue;
  const {tipo,nome,accent,deep,soft}=v;
  if((tipo!=="marca"&&tipo!=="montadora")||typeof nome!=="string"||!nome.trim()||nome.length>120||/[\u0000-\u001f\u007f]/.test(nome)||!hex(accent)||!hex(deep)||!hex(soft))continue;
  if(contraste("#ffffff",deep)<4.5||contraste("#ffffff",accent)<4.5||contraste("#1f2327",soft)<4.5)continue;
  if(!out.some(p=>p.tipo===tipo&&p.nome===nome))out.push({tipo,nome,accent,deep,soft});
 }
 return out;
}
export const PERFIL_MOBIS={accent:"#b7232d",deep:"#1f2327",soft:"#eaf2f6"};
export function coresDaFicha(perfis:readonly PerfilVisual[],contexto:string|null){
 const base=perfis.find(p=>p.tipo==="marca");
 const montadora=contexto?perfis.find(p=>p.tipo==="montadora"&&p.nome===contexto):undefined;
 return montadora??base??PERFIL_MOBIS;
}
