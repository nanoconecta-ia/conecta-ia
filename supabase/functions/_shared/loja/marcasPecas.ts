/** Marca da peça vem do espelho publicado, não da montadora nem de referência cruzada. */
export const chaveMarcaPeca=(v:unknown):string=>typeof v==="string"?v.trim().replace(/\s+/g," ").toLocaleLowerCase("pt-BR").slice(0,120):"";
type ProdutoMarca={id:string;marca?:string|null};
type MarcaAprovada={id:string;nome:string;tipo:string;status:string};
type MidiaMarca={marca_id:string;logo_png_url:string|null;logo_direitos:string|null;status:string};
export function marcasPecasDoCatalogo(produtos:readonly ProdutoMarca[],marcas:readonly MarcaAprovada[]=[],midias:readonly MidiaMarca[]=[]){
  const grupos=new Map<string,{nome:string;ids:Set<string>}>();
  for(const p of produtos){
    const id=chaveMarcaPeca(p.marca);if(!id)continue;
    const g=grupos.get(id)??{nome:p.marca!.trim(),ids:new Set<string>()};g.ids.add(p.id);grupos.set(id,g);
  }
  return [...grupos].map(([id,g])=>{
    const candidatas=marcas.filter(m=>m.tipo==="peca"&&m.status==="aprovado"&&chaveMarcaPeca(m.nome)===id);
    const aprovadas=candidatas.length===1?midias.filter(m=>m.marca_id===candidatas[0].id&&m.status==="aprovado"&&!!m.logo_direitos?.trim()):[];
    let logo:string|null=null;
    if(aprovadas.length===1&&aprovadas[0].logo_png_url){try{const u=new URL(aprovadas[0].logo_png_url);if(u.protocol==="https:"&&!u.username&&!u.password)logo=u.href;}catch{/* nome textual */}}
    return {id,nome:candidatas.length===1?candidatas[0].nome:g.nome,total:g.ids.size,logo};
  }).sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
}
