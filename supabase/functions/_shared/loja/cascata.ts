export type NoCascata = {id:string;pai_id:string|null;nome:string;slug:string;status:string};
export type RamoCascata = {nome:string;slug:string;total:number;filhos:RamoCascata[]};

/** Somente caminhos completos aprovados e com produto público na própria loja.
 * Total direto do nó; pai sem produto direto é apenas agrupador. */
export function montarCascata(nos:NoCascata[],produtos:{taxonomia_no_id:string|null}[]):RamoCascata[]{
 const mapa=new Map(nos.filter(n=>n.status==="aprovado").map(n=>[n.id,n]));
 const totais=new Map<string,number>();
 for(const p of produtos)if(p.taxonomia_no_id)totais.set(p.taxonomia_no_id,(totais.get(p.taxonomia_no_id)??0)+1);
 const raizes:RamoCascata[]=[];
 for(const id of totais.keys()){
   const caminho:NoCascata[]=[];const vistos=new Set<string>();let atual:string|null=id;
   while(atual!==null){
     if(vistos.has(atual)||caminho.length>=24){atual="invalido";break;}
     const no:NoCascata|undefined=mapa.get(atual);if(!no)break;
     vistos.add(atual);caminho.unshift(no);atual=no.pai_id;
   }
   if(atual!==null)continue;
   let nivel=raizes;
   for(const no of caminho){
     let ramo=nivel.find(n=>n.slug===no.slug);
     if(!ramo){ramo={nome:no.nome,slug:no.slug,total:totais.get(no.id)??0,filhos:[]};nivel.push(ramo);}
     nivel=ramo.filhos;
   }
 }
 function ordenar(ramos:RamoCascata[]){ramos.sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));for(const r of ramos)ordenar(r.filhos);}
 ordenar(raizes);return raizes;
}
