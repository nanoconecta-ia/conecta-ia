import {useState} from "react";
import {Icone} from "./Icone.tsx";
import "./galeria-fotos-mobis.css";

/** Só recebe fotos publicáveis do SKU físico. Nunca usa imagem ilustrativa como substituta. */
export function GaleriaFotosMobis({sku,fotos}:{sku:string;fotos:readonly string[]}){
 const imagens=[...new Set(fotos.filter(s=>typeof s==="string"&&/^https?:\/\//i.test(s)))].slice(0,8);
 const [indice,setIndice]=useState(0);
 const atual=Math.min(indice,Math.max(0,imagens.length-1));
 return <section className="ma-galeria" aria-label={"Galeria de fotos da peça "+sku}>
  <div className="ma-galeria-principal">
   {imagens.length?<a href={imagens[atual]} target="_blank" rel="noopener noreferrer" aria-label={"Ampliar fotografia "+(atual+1)+" do SKU "+sku}><img src={imagens[atual]} alt={"Foto real aprovada da peça física "+sku+", imagem "+(atual+1)}/></a>:<span role="status">Foto real da peça em preparação</span>}
  </div>
  {imagens.length>1&&<>
   <div className="ma-galeria-controles"><button type="button" aria-label="Foto anterior" onClick={()=>setIndice((atual+imagens.length-1)%imagens.length)}><Icone nome="seta-esquerda"/></button><span aria-live="polite">{atual+1} / {imagens.length}</span><button type="button" aria-label="Próxima foto" onClick={()=>setIndice((atual+1)%imagens.length)}><Icone nome="seta-direita"/></button></div>
   <div className="ma-galeria-miniaturas">{imagens.map((src,i)=><button key={src} type="button" aria-label={"Selecionar foto "+(i+1)} aria-pressed={i===atual} onClick={()=>setIndice(i)}><img src={src} alt="" loading="lazy"/></button>)}</div>
  </>}
 </section>;
}
