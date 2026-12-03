import {useState} from "react";
import {IconeMA} from "./IconeMA.tsx";
import {LogoMontadoraMobis} from "./LogoMontadoraMobis.tsx";
import {GRUPOS_MONTADORAS_MOBIS} from "../lib/gruposMontadorasMobis.ts";

export function GruposMontadorasMobis({logos}:{logos?:Readonly<Record<string,string>>}){
  const [grupo,setGrupo]=useState<string>("utilitarios-diesel");
  const atual=GRUPOS_MONTADORAS_MOBIS.find(g=>g.id===grupo)??GRUPOS_MONTADORAS_MOBIS[0];
  return <div className="ma-grupos-montadoras">
    <h2>Montadoras do Brasil</h2>
    <p>Escolha um grupo de referência. A presença da marca não confirma catálogo, estoque ou aplicação.</p>
    <div className="ma-grupos-grade" role="group" aria-label="Grupos de montadoras">
      {GRUPOS_MONTADORAS_MOBIS.map(g=><button key={g.id} type="button" aria-pressed={grupo===g.id} aria-controls="ma-grupos-marcas" onClick={()=>setGrupo(g.id)} data-ma-grupo={g.id}>
        <IconeMA id={g.icone} apresentacao="vetor" uso="publico" variante="grafite" tamanho={36}/>
        <strong>{g.nome}</strong>
        <small>{g.marcas.length} marcas de referência</small>
      </button>)}
    </div>
    <div id="ma-grupos-marcas" className="ma-grupos-marcas" aria-label={"Marcas de "+atual.nome}>
      <h3>{atual.nome}</h3>
      <div className="ma-grupos-logos">{atual.marcas.map(nome=><LogoMontadoraMobis key={nome} marca={nome} logos={logos}/>)}</div>
    </div>
    <p className="ma-grupos-nota">Ilustrações de segmentos. Consulte as linhas de veículos e aplicações disponíveis abaixo.</p>
  </div>;
}
