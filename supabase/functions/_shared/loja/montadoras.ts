/** Faceta comercial: somente vínculos estruturados, nunca inferência por nome de peça/modelo. */
import type { Aplicacao } from "./publica.ts";
export type AplicacaoMontadora = Aplicacao & { montadora_id?: string | null };
export type MontadoraCatalogo = { id: string; nome: string; total: number };
export const idMontadoraValido = (id:unknown):id is string => typeof id==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export function montadorasDoCatalogo(aplicacoes:readonly AplicacaoMontadora[], nomes:readonly {id:string;nome:string}[]):MontadoraCatalogo[]{
  const porId=new Map<string,Set<string>>();
  for(const a of aplicacoes){
    if(!idMontadoraValido(a.montadora_id))continue;
    const itens=porId.get(a.montadora_id)??new Set<string>();
    itens.add(a.produto_id);porId.set(a.montadora_id,itens);
  }
  return nomes.filter(m=>idMontadoraValido(m.id)&&!!m.nome?.trim()&&porId.has(m.id))
    .map(m=>({id:m.id,nome:m.nome.trim(),total:porId.get(m.id)!.size}))
    .sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
}
export function aplicacoesDaMontadora(aplicacoes:readonly AplicacaoMontadora[], montadora:string, disponiveis:readonly MontadoraCatalogo[]):AplicacaoMontadora[]{
  if(!montadora)return [...aplicacoes];
  if(!disponiveis.some(m=>m.id===montadora))return [];
  return aplicacoes.filter(a=>a.montadora_id===montadora);
}
