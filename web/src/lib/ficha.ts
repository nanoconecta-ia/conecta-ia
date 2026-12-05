import type { PaginaAplicacao, Produto, ProdutoAplicacao, ProdutoCodigo } from "@/lib/tipos";

/**
 * Regras da ficha pública (catálogo enriquecido). Funções puras, sem acesso a banco,
 * para poderem ser testadas e reaproveitadas pela página e pelo JSON-LD.
 *
 * Decisões aplicadas (docs/conector-ia/regra-mestra-catalogo-enriquecido-sem-preco-sem-foto):
 *  - O preço do Bling NÃO é preço autorizado de catálogo: catálogo informativo não mostra preço.
 *  - Compatibilidade incerta nunca é anunciada: só aplicação/OEM `aprovado` aparece.
 *  - Aplicações pendentes → página informativa fica noindex.
 */

export type OrigemFicha = "catalogo_informativo" | "oferta_comercial";

/**
 * Hoje toda ficha pública é `catalogo_informativo` (piloto, Fase 1 — modo WhatsApp, sem checkout).
 * Vira `oferta_comercial` só quando o lojista autorizar a exposição de preço/imagem por produto
 * (decisão em aberto em docs/ARQUITETURA.md §11). Até lá, sem preço.
 */
export function origemFicha(_loja: { modo_venda: string }): OrigemFicha {
  return "catalogo_informativo";
}

/** Preço só pode aparecer numa oferta comercial autorizada. Informativo → nunca. */
export function precoPublicoAutorizado(loja: { modo_venda: string }): boolean {
  return origemFicha(loja) === "oferta_comercial";
}

/**
 * Página informativa sem aplicação confirmada é incerta → noindex (não disputa busca).
 * Passa a indexável quando há oferta autorizada ou pelo menos uma aplicação aprovada.
 */
export function deveIndexar(args: { precoAutorizado: boolean; aplicacoesAprovadas: number; autorizacaoSeoVerificada?: boolean }): boolean {
  return args.autorizacaoSeoVerificada === true && (args.precoAutorizado || args.aplicacoesAprovadas > 0);
}

/** Faixa de anos legível a partir de ano_inicial/ano_final (sem inventar o que falta). */
export function faixaAnos(a: Pick<ProdutoAplicacao, "ano_inicial" | "ano_final">): string | null {
  if (a.ano_inicial && a.ano_final) return a.ano_inicial === a.ano_final ? `${a.ano_inicial}` : `${a.ano_inicial}–${a.ano_final}`;
  if (a.ano_inicial) return `${a.ano_inicial} (fim não informado)`;
  if (a.ano_final) return `até ${a.ano_final}`;
  return null;
}

/**
 * Dados estruturados schema.org com os MESMOS valores exibidos na página.
 * Sem Offer quando o preço não é autorizado (nunca anuncia preço/estoque que a página não mostra).
 * Sem campos vazios (não inventa GTIN, imagem nem descrição).
 */
/** Validação matemática GS1; não comprova titularidade nem substitui fonte aprovada. */
export function gtinValido(g:unknown):g is string {
 if(typeof g!=="string" || !/^\d+$/.test(g) || ![8,12,13,14].includes(g.length) || /^0+$/.test(g))return false;
 let soma=0;
 for(let i=g.length-2,peso=3;i>=0;i--,peso=peso===3?1:3)soma+=Number(g[i])*peso;
 return (10-soma%10)%10===Number(g[g.length-1]);
}
function codigoUnico(codigos:readonly ProdutoCodigo[],tipo:ProdutoCodigo["tipo"]):string|null {
 const valores=[...new Set(codigos.filter(c=>c.tipo===tipo&&c.valor.trim()&&c.coletado_em&&Number.isFinite(Date.parse(c.coletado_em))).map(c=>c.valor.trim()))];
 return valores.length===1?valores[0]:null;
}
export function montarJsonLdProduto(args: {
  produto: Produto;
  url: string;
  imagemUrl?: string | null;
  precoAutorizado: boolean;
  codigos?:readonly ProdutoCodigo[];
}): Record<string, unknown> {
  const { produto, url, imagemUrl, precoAutorizado } = args;
  const ld: Record<string, unknown> = { "@context": "https://schema.org", "@type": "Product", name: produto.nome ?? undefined };
  if (produto.sku) ld.sku = produto.sku;
  const gtin=codigoUnico(args.codigos??[],"ean");
  if(gtinValido(gtin)&&gtin===produto.gtin)ld[`gtin${gtin.length}`]=gtin;
  const mpn=codigoUnico(args.codigos??[],"fabricante");
  if(mpn)ld.mpn=mpn;
  if (produto.marca) ld.brand = { "@type": "Brand", name: produto.marca };
  if (imagemUrl) ld.image = imagemUrl;
  if (produto.descricao) ld.description = produto.descricao;
  if (precoAutorizado && produto.preco && Number.isFinite(produto.preco) && produto.preco > 0 && produto.estoque!==null && Number.isFinite(produto.estoque)) {
    ld.offers = {
      "@type": "Offer",
      price: produto.preco,
      priceCurrency: "BRL",
      url,
      availability: (produto.estoque ?? 0) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    };
  }
  return ld;
}

/* ---- Páginas de aplicação (1 SKU → N páginas por veículo) ---- */

export function veiculoRotulo(a: Pick<ProdutoAplicacao, "modelo" | "motorizacao" | "ano_inicial" | "ano_final">): string {
  const anos = faixaAnos(a);
  return [a.modelo, a.motorizacao, anos].filter(Boolean).join(" ");
}

/** Título da página da aplicação: usa o definido no enriquecimento ou deriva (sem inventar nada novo). */
export function tituloAplicacao(pa: PaginaAplicacao): string {
  if (pa.aplicacao.pagina_titulo?.trim()) return pa.aplicacao.pagina_titulo.trim();
  const base = pa.produto.nome ?? "Peça";
  return `${base} — ${veiculoRotulo(pa.aplicacao)}`.trim();
}

export function descricaoAplicacao(pa: PaginaAplicacao): string | undefined {
  if (pa.aplicacao.pagina_descricao?.trim()) return pa.aplicacao.pagina_descricao.trim().slice(0, 160);
  if (pa.produto.descricao?.trim()) return pa.produto.descricao.trim().slice(0, 160);
  return undefined;
}

/** Página de aplicação indexa só quando marcada indexável (o banco já exige status aprovado para isso). */
export function deveIndexarAplicacao(pa: PaginaAplicacao, autorizacaoSeoVerificada=false): boolean {
  return autorizacaoSeoVerificada===true && pa.aplicacao.pagina_indexavel === true;
}

/** JSON-LD da aplicação: peça para um veículo, com MPN industrial aprovado (nunca OEM de outra identidade). Nunca com preço (catálogo informativo). */
export function montarJsonLdAplicacao(args: { pa: PaginaAplicacao; url: string; imagemUrl?: string | null }): Record<string, unknown> {
  const { pa, url, imagemUrl } = args;
  const mpn = codigoUnico(pa.codigos,"fabricante");
  const ld: Record<string, unknown> = { "@context": "https://schema.org", "@type": "Product", name: tituloAplicacao(pa), url };
  if (pa.produto.sku) ld.sku = pa.produto.sku;
  if (mpn) ld.mpn = mpn;
  if (pa.produto.marca) ld.brand = { "@type": "Brand", name: pa.produto.marca };
  if (imagemUrl) ld.image = imagemUrl;
  const desc = descricaoAplicacao(pa);
  if (desc) ld.description = desc;
  return ld;
}
