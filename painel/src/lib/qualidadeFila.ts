/** Completude observável do espelho, não confiança do agente nem autorização de publicação. */
export type BaseQualidadeFila = { sku?: string|null; nome?: string|null; marca?: string|null; gtin?: string|null; descricao_curta?: string|null; descricao_complementar?: string|null; peso_kg?: number|null; largura_cm?: number|null; altura_cm?: number|null; profundidade_cm?: number|null; situacao?: string|null };
export function qualidadeFila(p: BaseQualidadeFila, taxonomia: string|null, dados: {oem: boolean; aplicacao: boolean; imagem: boolean}) {
  const preenchido = (v: string|null|undefined) => Boolean(v?.replace(/<[^>]*>/g,"").replace(/&nbsp;/gi," ").trim());
  const gtin = (p.gtin??"").trim();
  const valido = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(gtin) && [...gtin].reverse().reduce((s,d,i)=>s+Number(d)*(i%2===0?1:3),0)%10===0 && !/^0+$/.test(gtin);
  const criterios: [string,boolean][] = [
    ["Identidade (SKU e nome)",preenchido(p.sku)&&preenchido(p.nome)],
    ["Marca cadastrada",preenchido(p.marca)],["GTIN com dígito válido",valido],
    ["Descrição curta",preenchido(p.descricao_curta)],["Descrição longa",preenchido(p.descricao_complementar)],
    ["Taxonomia definida",Boolean(taxonomia && !/sem classifica/i.test(taxonomia))],
    ["Peso e dimensões", [p.peso_kg,p.largura_cm,p.altura_cm,p.profundidade_cm].every(v=>typeof v==="number"&&v>0)],
    ["OEM aprovado",dados.oem],["Aplicação aprovada com intervalo",dados.aplicacao],["Imagem aprovada",dados.imagem],
  ];
  const atendidos=criterios.filter(([,v])=>v).length;
  const nota=Math.round(100*atendidos/criterios.length);
  const nivel: "vermelho"|"amarelo"|"verde"=p.situacao!=="A"||nota<60?"vermelho":nota<100?"amarelo":"verde";
  return {nota,nivel,criterios,atendidos};
}
