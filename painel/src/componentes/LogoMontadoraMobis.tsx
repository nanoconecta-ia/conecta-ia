import { useState } from "react";
import { logoMontadoraMobis } from "../lib/logoMontadoraMobis.ts";

export function LogoMontadoraMobis({modelo,logos}:{modelo:string;logos?:Readonly<Record<string,string>>}){
  const marca=logoMontadoraMobis(modelo,logos);
  const [falhou,setFalhou]=useState<string|null>(null);
  if(!marca)return null;
  return <span className="ma-logo-montadora" data-montadora-nome={marca.nome}>
    {marca.url&&falhou!==marca.url
      ? <img src={marca.url} alt={"Logotipo "+marca.nome} width={120} height={48} decoding="async" referrerPolicy="no-referrer" onError={()=>setFalhou(marca.url)}/>
      : <span className="ma-logo-montadora-texto">{marca.nome}</span>}
  </span>;
}
