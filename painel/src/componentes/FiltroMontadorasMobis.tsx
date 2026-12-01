import { LogoMontadoraMobis } from "./LogoMontadoraMobis.tsx";
import { GRUPOS_MONTADORAS_MOBIS } from "../lib/gruposMontadorasMobis.ts";
export type MontadoraFiltroMobis={id:string;nome:string;total:number;logo?:string|null};
const prioridade:readonly string[]=GRUPOS_MONTADORAS_MOBIS[0].marcas;
const ordem=(nome:string)=>{const i=prioridade.findIndex(m=>m.toLowerCase()===nome.toLowerCase());return i<0?prioridade.length:i;};
export function FiltroMontadorasMobis({marcas,ativa,logos,onEscolher,tipo="montadora"}:{marcas:readonly MontadoraFiltroMobis[];ativa:string;logos?:Readonly<Record<string,string>>;onEscolher:(id:string)=>void;tipo?:"montadora"|"peca"}){
  const disponiveis=marcas.filter(m=>m.id&&m.nome&&Number.isFinite(m.total)&&m.total>0).sort((a,b)=>(tipo==="montadora"?ordem(a.nome)-ordem(b.nome):0)||a.nome.localeCompare(b.nome,"pt-BR"));
  if(!disponiveis.length)return null;
  return <section className="ma-filtro-montadoras" aria-label={tipo==="montadora"?"Filtrar por montadora":"Filtrar por marca da peça"}>
    <h2>{tipo==="montadora"?"Montadoras do catálogo":"Marcas de autopeças"}</h2>
    <div className="ma-filtro-montadoras-lista" role="group" aria-label={tipo==="montadora"?"Montadoras com produtos":"Marcas de peças com produtos"}>
      <button type="button" aria-pressed={!ativa} onClick={()=>onEscolher("")} className="ma-filtro-montadoras-todas">Todas</button>
      {disponiveis.map(m=><button key={m.id} type="button" aria-pressed={ativa===m.id} aria-label={(tipo==="montadora"?"Filtrar produtos ":"Filtrar marca ")+m.nome} title={m.nome+" · "+m.total+" produtos para consulta"} onClick={()=>onEscolher(m.id)}><LogoMontadoraMobis marca={m.nome} logos={tipo==="montadora"?logos:m.logo?{[m.nome]:m.logo}:undefined}/><small>{m.total}</small></button>)}
    </div>
  </section>;
}
