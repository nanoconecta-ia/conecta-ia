// Escolhe o que mostrar como capa visual de um produto: a foto real quando o
// Bling/lojista já forneceu uma, senão o glifo MA Display mais próximo da
// categoria do produto. Nunca inventa imagem: o retorno "ilustrativa" é um id
// canônico da biblioteca MA, que o renderizador exibe com o rótulo "Imagem
// ilustrativa — referência visual".
import { ICONES_MA } from "./maIcones.ts";

export interface EscolhaVisual {
  fonte: "real" | "ilustrativa" | "ausente";
  /** URL só quando fonte==="real". */
  src?: string;
  /** Id da biblioteca MA só quando fonte==="ilustrativa". */
  iconeId?: string;
  /** Rótulo humano para alt/title. */
  rotulo: string;
}

/** Mapa de termos de produto para um id da biblioteca MA. Procurado em ordem;
 * primeira correspondência vence. Mantido ao lado da biblioteca para manter o
 * controle no mesmo lugar e evitar invenção por regex espalhada. */
const PALAVRAS_PARA_ICONE: ReadonlyArray<readonly [RegExp, string]> = [
  [/motor\s+completo|conjunto\s+motor/i, "componente.motor-completo"],
  [/motor\s+parcial|short\s*block/i, "componente.motor-parcial"],
  [/bloco\s+parcial|bloco\s+do\s+motor/i, "componente.bloco-parcial"],
  [/virabrequim|girabrequim/i, "componente.virabrequim"],
  [/bronzina/i, "componente.bronzina"],
  [/biela/i, "componente.biela"],
  [/pist[aã]o/i, "componente.pistao"],
  [/jet\s*cooler|bico\s+pulveriza/i, "componente.jet-cooler"],
  [/junta\s+do?\s+cabe[cç]ote/i, "componente.junta-cabecote"],
  [/parafuso\s+do?\s+cabe[cç]ote/i, "componente.parafuso-cabecote"],
  [/cabe[cç]ote\s+parcial/i, "componente.cabecote-parcial"],
  [/cabe[cç]ote/i, "componente.cabecote"],
  [/comando|eixo\s+de\s+cames?/i, "componente.comando"],
  [/v[aá]lvula\s+de?\s+admiss[aã]o/i, "componente.valvula-admissao"],
  [/v[aá]lvula\s+de?\s+escape/i, "componente.valvula-escape"],
  [/guia\s+de?\s+v[aá]lvula/i, "componente.guia-valvula"],
  [/retentor\s+de?\s+admiss[aã]o/i, "componente.retentor-admissao"],
  [/retentor\s+de?\s+escape/i, "componente.retentor-escape"],
  [/coletor\s+de?\s+admiss[aã]o|cole(c|ç)[aã]o\s+admiss[aã]o|manifold\s+admiss/i, "componente.coletor-admissao"],
  [/coletor\s+de?\s+escape|manifold\s+escape/i, "componente.coletor-escape"],
  // Sistemas (fallback mais largo)
  [/freio|pastilha|disco/i, "sistema.freios"],
  [/suspens|amortec|bandeja/i, "sistema.suspensao"],
  [/transmiss|embreagem|c[aâ]mbio/i, "sistema.transmissao"],
  [/radiador|arrefecimento|bomba\s+d.?\s*[aá]gua/i, "sistema.arrefecimento"],
  [/el[eé]tric|alternador|bateria|sensor|chicote/i, "sistema.eletrica"],
  [/filtro/i, "sistema.filtros"],
  [/[oó]leo|lubrificante/i, "sistema.lubrificantes"],
  [/carroceria|lataria|retrovisor|parachoque/i, "sistema.carroceria"],
  [/acess[oó]rio|ferramenta/i, "sistema.acessorios"],
  [/motor/i, "sistema.motor"],
];

function iconeExiste(id: string): boolean {
  return ICONES_MA.some(i => i.id === id && i.estado !== "revogado");
}

/** Escolhe a capa visual de um produto. */
export function escolherVisual(produto: { sku?: string | null; nome?: string | null; categoria?: string | null; imagem?: string | null }): EscolhaVisual {
  const rotulo = produto.nome?.trim() || produto.sku?.trim() || "Produto";
  if (produto.imagem && produto.imagem.trim()) return { fonte: "real", src: produto.imagem.trim(), rotulo };
  const texto = [produto.nome, produto.categoria].filter(Boolean).join(" ");
  if (!texto) return { fonte: "ausente", rotulo };
  for (const [re, id] of PALAVRAS_PARA_ICONE) { if (re.test(texto) && iconeExiste(id)) return { fonte: "ilustrativa", iconeId: id, rotulo }; }
  return { fonte: "ausente", rotulo };
}
