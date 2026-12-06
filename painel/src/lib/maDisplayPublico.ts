// Projeção da ficha R05 exclusivamente sobre contrato da vitrine aprovado no servidor.
import type { FichaVeiculo, EspecificacaoPublica } from "./ficha.ts";
export type ReferenciaPublica = { tipo: string; valor: string };
export type EntradaEngenharia = { previa?: boolean; referencias?: readonly ReferenciaPublica[]; veiculos?: readonly FichaVeiculo[]; especificacoes?: readonly EspecificacaoPublica[] };
const texto = (v: unknown, max = 250): v is string => typeof v === "string" && !!v.trim() && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const ano = (v: unknown): v is number | null => v === null || (typeof v === "number" && Number.isInteger(v) && v >= 1900 && v <= 2100);
export function engenhariaPublica(e: EntradaEngenharia) {
 const refs: ReferenciaPublica[] = [], especificacoes: EspecificacaoPublica[] = [], veiculos: FichaVeiculo[] = [];
 if (e.previa !== true) {
  for (const r of e.referencias ?? []) {
   if (!r || !["oem","fabricante","ean","sku","similar","substituto","antigo"].includes(r.tipo) || !texto(r.valor,80)) continue;
   if (!refs.some(x=>x.tipo===r.tipo&&x.valor===r.valor)) refs.push({tipo:r.tipo,valor:r.valor});
  }
  for (const s of e.especificacoes ?? []) if(s && texto(s.campo,80)&&texto(s.rotulo,120)&&texto(s.valor)) especificacoes.push({campo:s.campo,rotulo:s.rotulo,valor:s.valor});
  for (const v of e.veiculos ?? []) {
   if (!v || !texto(v.modelo,160) || !ano(v.de) || !ano(v.ate) || (v.de!==null&&v.ate!==null&&v.de>v.ate)) continue;
   veiculos.push({modelo:v.modelo,motor:texto(v.motor,100)?v.motor:null,de:v.de,ate:v.ate,tipo:null});
  }
 }
 return { identidade:refs.filter(r=>["fabricante","ean","sku"].includes(r.tipo)),oem:refs.filter(r=>r.tipo==="oem"),intercambio:refs.filter(r=>["similar","substituto","antigo"].includes(r.tipo)),especificacoes,veiculos };
}
export function periodoDocumentado(de:number|null,ate:number|null):string {
 if(de!==null&&ate!==null)return de===ate?String(de):de+"–"+ate;
 if(de!==null)return de+" · fim não informado";
 if(ate!==null)return "Até "+ate+" · início não informado";
 return "Período não informado";
}
