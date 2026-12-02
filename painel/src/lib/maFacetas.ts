export type FiltroGlobalMA={marca:string;montadora:string;categoria:string};
export const SEM_FILTRO_MA:FiltroGlobalMA={marca:"",montadora:"",categoria:""};
export type FacetaMA={id:string;nome:string;total:number;logo:string|null};
export type NoMA=FacetaMA&{pai_id:string|null;slug:string|null};
export type FacetasMA={ok:true;ids:string[];total:number;marcas:FacetaMA[];montadoras:FacetaMA[];categorias:NoMA[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function logoSeguroMA(valor:unknown):string|null{
 if(typeof valor!=="string")return null;
 try{const u=new URL(valor);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export function interpretarFacetasMA(data:unknown):FacetasMA|null{
 if(!data||typeof data!=="object")return null;
 const d=data as FacetasMA;
 if(d.ok!==true||!Number.isSafeInteger(d.total)||d.total<0||!Array.isArray(d.ids)||d.ids.length>100||d.ids.length>d.total||new Set(d.ids).size!==d.ids.length||!d.ids.every(x=>typeof x==="string"&&uuid.test(x)))return null;
 const base=(v:unknown,idUuid:boolean):v is FacetaMA[]=>Array.isArray(v)&&new Set(v.map(x=>x?.id)).size===v.length&&v.every(x=>x&&typeof x.id==="string"&&x.id.length>0&&(!idUuid||uuid.test(x.id))&&typeof x.nome==="string"&&x.nome.trim().length>0&&Number.isSafeInteger(x.total)&&x.total>0);
 if(!base(d.marcas,false)||!base(d.montadoras,true)||!base(d.categorias,true)||!d.categorias.every(x=>(x.pai_id===null||typeof x.pai_id==="string"&&uuid.test(x.pai_id))&&(x.slug===null||typeof x.slug==="string")))return null;
 const limpar=(x:FacetaMA)=>({id:x.id,nome:x.nome,total:x.total,logo:logoSeguroMA(x.logo)});
 return {ok:true,ids:d.ids,total:d.total,marcas:d.marcas.map(limpar),montadoras:d.montadoras.map(limpar),categorias:d.categorias.map(x=>({...limpar(x),pai_id:x.pai_id,slug:x.slug}))};
}
export function caminhoCategoriaMA(nos:readonly NoMA[],id:string):NoMA[]{
 const mapa=new Map(nos.map(n=>[n.id,n])),vistos=new Set<string>(),r:NoMA[]=[];
 let n=mapa.get(id);while(n){if(vistos.has(n.id))return [];vistos.add(n.id);r.unshift(n);if(!n.pai_id)break;n=mapa.get(n.pai_id);}
 return r;
}
