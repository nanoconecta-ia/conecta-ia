import { useState } from "react";
import { logoMontadoraMobis, logoPorNomeMontadoraMobis } from "../lib/logoMontadoraMobis.ts";

export function LogoMontadoraMobis({modelo,marca:nomeMarca,logos}:{modelo?:string;marca?:string;logos?:Readonly<Record<string,string>>}){
  const marca=nomeMarca?logoPorNomeMontadoraMobis(nomeMarca,logos):modelo?logoMontadoraMobis(modelo,logos):null;
  const [falhou,setFalhou]=useState<string|null>(null);
  if(!marca)return null;
  return <span className="ma-logo-montadora" data-montadora-nome={marca.nome} data-midia-estado={marca.url&&falhou!==marca.url?"aprovada":"nome-textual"}>
    {marca.url&&falhou!==marca.url
      ? <img src={marca.url} alt={"Logotipo "+marca.nome} width={120} height={48} decoding="async" referrerPolicy="no-referrer" onError={()=>setFalhou(marca.url)}/>
      : <span className="ma-logo-montadora-texto">{marca.nome}</span>}
  </span>;
}
