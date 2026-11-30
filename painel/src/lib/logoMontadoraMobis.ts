import { MONTADORAS_MOBIS, modelosAprovadosDaMontadora } from "./blocosCatalogoMobis.ts";

/** Identidade de linha apenas; não identifica fabricante da peça nem homologa aplicação.
 * Somente a mídia liberada pelo contrato público é aceita; nunca busca logos externos. */
export function logoMontadoraMobis(modelo:string,logos:Readonly<Record<string,string>>|undefined){
  const candidatas=MONTADORAS_MOBIS.filter(m=>modelosAprovadosDaMontadora(m.nome,[modelo]).length===1);
  if(candidatas.length!==1)return null;
  return logoPorNomeMontadoraMobis(candidatas[0].nome,logos);
}

/** Nome explícito do inventário visual, não inferido por SKU. */
export function logoPorNomeMontadoraMobis(nome:string,logos:Readonly<Record<string,string>>|undefined){
  const normalizar=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
  const entradas=Object.entries(logos??{}).filter(([k])=>normalizar(k)===normalizar(nome));
  let url:string|null=null;
  if(entradas.length===1){
    try{
      const u=new URL(entradas[0][1]);
      if(u.protocol==="https:"&&!u.username&&!u.password)url=u.href;
    }catch{/* Sem mídia válida: texto simples. */}
  }
  return {nome,url};
}
