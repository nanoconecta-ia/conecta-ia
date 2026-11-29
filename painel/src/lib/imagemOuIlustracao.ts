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
  // Ordem importa: termos mais específicos antes dos mais gerais.
  // Motor e árvore do cabeçote:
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
  [/coletor\s+de?\s+admiss[aã]o|manifold\s+admiss/i, "componente.coletor-admissao"],
  [/coletor\s+de?\s+escape|manifold\s+escape/i, "componente.coletor-escape"],
  // Suspensão e direção:
  [/amortec/i, "componente.amortecedor"],
  [/mola\s+(helicoidal|de\s+suspens|dianteir|traseir)/i, "componente.mola-suspensao"],
  [/bandeja\s+(dianteir|traseir|suspens|inferior|superior)/i, "componente.bandeja-suspensao"],
  [/piv[oô]\s+(de\s+)?(dianteir|traseir|suspens|bandeja)|r[oó]tula\s+(bandeja|inferior|superior)/i, "componente.pivo-suspensao"],
  [/terminal\s+(de\s+)?dire[cç][aã]o/i, "componente.terminal-direcao"],
  [/bieleta\s+estabiliz|bieleta\s+barra/i, "componente.bieleta-estabilizadora"],
  [/barra\s+estabiliz/i, "componente.barra-estabilizadora"],
  [/coxim/i, "componente.coxim"],
  [/rolamento\s+(do\s+)?cubo|rolamento\s+(da\s+)?roda/i, "componente.rolamento-cubo"],
  // Elétrica e partida:
  [/alternador/i, "componente.alternador"],
  [/motor\s+de\s+arranque|motor\s+de\s+partida|arranque/i, "componente.motor-arranque"],
  [/bateria/i, "componente.bateria"],
  [/bobina\s+(de\s+)?igni[cç][aã]o/i, "componente.bobina-ignicao"],
  [/sensor/i, "componente.sensor"],
  [/chicote/i, "componente.chicote"],
  // Embreagem e transmissão:
  [/kit\s+(de\s+)?embreagem/i, "componente.kit-embreagem"],
  [/disco\s+(de\s+)?embreagem/i, "componente.disco-embreagem"],
  [/plat[oô]\s+(de\s+)?embreagem|prato\s+(de\s+)?embreagem/i, "componente.plato-embreagem"],
  [/rolamento\s+(de\s+)?embreagem/i, "componente.rolamento-embreagem"],
  [/volante\s+(do\s+)?motor/i, "componente.volante-motor"],
  [/homocin[eé]tica|junta\s+homocin/i, "componente.homocinetica"],
  [/semi[-\s]?eixo/i, "componente.semi-eixo"],
  // Cilindros (atenção: freio/embreagem — o termo "mestre" vs "auxiliar" discrimina):
  [/cilindro\s+mestre/i, "componente.cilindro-mestre"],
  [/cilindro\s+(auxiliar|escravo|de\s+roda)/i, "componente.cilindro-auxiliar"],
  // Freios:
  [/pastilha\s+(de\s+)?freio/i, "componente.pastilha-freio"],
  [/disco\s+(de\s+)?freio/i, "componente.disco-freio"],
  [/pin[cç]a\s+(de\s+)?freio|c[aá]liper/i, "componente.pinca-freio"],
  [/tambor\s+(de\s+)?freio/i, "componente.tambor-freio"],
  [/flex[ií]vel\s+(de\s+)?freio|mangueira\s+(de\s+)?freio/i, "componente.flexivel-freio"],
  // Arrefecimento (ventoinha antes de radiador porque "ventoinha do radiador" é frequente):
  [/eletroventil|ventoinha/i, "componente.ventoinha"],
  [/radiador/i, "componente.radiador-core"],
  [/bomba\s+d.?\s*[aá]gua/i, "componente.bomba-dagua"],
  [/termost[aá]tica|v[aá]lvula\s+termostat/i, "componente.valvula-termostatica"],
  [/mangueira\s+(de\s+)?arrefec|mangueira\s+(do\s+)?radiador/i, "componente.mangueira-arrefec"],
  // Alimentação:
  [/bico\s+injetor|injetor/i, "componente.bico-injetor"],
  [/bomba\s+(de\s+)?combust[ií]vel/i, "componente.bomba-combustivel"],
  [/corpo\s+(de\s+)?borboleta|\bTBI\b/i, "componente.corpo-borboleta"],
  // Sistemas (fallback mais largo quando componente específico não bate):
  [/freio|pastilha/i, "sistema.freios"],
  [/suspens|bandeja/i, "sistema.suspensao"],
  [/transmiss|embreagem|c[aâ]mbio/i, "sistema.transmissao"],
  [/arrefecimento/i, "sistema.arrefecimento"],
  [/el[eé]tric/i, "sistema.eletrica"],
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
