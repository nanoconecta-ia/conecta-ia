// S18: fronteira comercial exclusiva do conector-mcp (clientes externos, inclusive OAuth).
// Não altera o chat administrativo, executor, RLS, aprovação humana ou autorização do Porteiro.
// Novas ferramentas externas exigem revisão explícita. Não confundir fabricante técnico com fornecedor comercial.
export const MCP_TECNICAS = new Set([
  "conecta.catalogo.resumo", "nano.diagnostico.ia", "conecta.catalogo.listar", "conecta.catalogo.ver",
  "engenharia.oem.buscar", "conecta.enriquecimento.pendentes", "conecta.enriquecimento.reivindicar",
  "conecta.enriquecimento.concluir", "conecta.travas.consultar", "conecta.proposta.estado",
  "conecta.proposta.criar", "conecta.enriquecimento.propor", "conecta.codigo.propor",
  "conecta.aplicacao.propor", "nano.atividade.registrar", "conecta.imagem.propor",
  "conecta.midia.anexar_produto", "conecta.banner.anexar", "conecta.contexto.produto_ativo",
  "bling.status.consultar", "bling.produtos.consultar", "bling.categorias.consultar",
  "bling.produtos.preparar_reativacao", "bling.produtos.preparar_atualizacao",
  "bling.categorias.preparar_alteracao_lote", "bling.categorias.preparar_criacao",
  "engenharia.taxonomia.buscar", "engenharia.duplicidade.detectar", "engenharia.compartilhamento.sugerir",
  "engenharia.intercambio.listar", "engenharia.bula.verificar", "engenharia.consulta.interpretar",
  "engenharia.cruzados.verificar", "engenharia.aplicacoes.validar",
]);
// Operações comerciais, cadastro com preço, consultas que inferem disponibilidade por estoque,
// estado de publicação que inclui teste de preço e conhecimento interno de texto livre ficam no painel/chat.
export const MCP_RESTRITAS = new Set([
  "bling.produtos.preparar_alteracao_preco", "bling.produtos.preparar_cadastro",
  "bling.estoque.consultar", "bling.precos.consultar", "engenharia.loja.condicoes",
  "engenharia.loja.pecas_do_veiculo", "engenharia.loja.filtros",
  "conecta.publicacao.preparar", "conhecimento.buscar",
]);
export const ferramentaTecnicaMcp = (id: string) => MCP_TECNICAS.has(id) && !MCP_RESTRITAS.has(id);
const normal = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const termos = /(?:^|[^a-z0-9])(?:precos?|prices?|estoques?|stocks?|custos?|costs?|fornecedores?|suppliers?|vendors?|margem|margin|markup|frete|freight|parcelas?|pagamentos?|payment|descontos?|discount|cotacoes?|quotation|saldo_virtual_total|saldo_fisico_total|saldo_estoque|saldo_disponivel|quantidade_disponivel|disponibilidade_comercial)(?:$|[^a-z0-9])/;
const chave = (s: string) => {
  const n = normal(s);
  return termos.test(n) || /(?:preco|estoque|fornecedor|supplier|saldo(?:virtual|fisico|disponivel)|(?:preco|valor|price|unit)cost|custounitario|custototal|costprice|stockqty|stockquantity|purchaseprice|saleprice)/.test(n.replace(/[^a-z0-9]/g,""));
};
const texto = (s: string) => chave(s) || /(?:R\s*\$|\b(?:BRL|USD|EUR)\s*\d|\d[\d.,]*\s*(?:reais|d[oó]lares|euros)\b)/i.test(s);
const descritores = new Set(["campo","field","chave","nome_campo","tipo","operacao","key","atributo"]);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const escolher = (v: unknown, keys: readonly string[]) => obj(v) ? Object.fromEntries(keys.filter(k => Object.hasOwn(v,k)).map(k => [k,v[k]])) : {};
/** Impede propostas indiretas (campo/valor, antes/depois, lista de campos, texto monetário). Não ecoa entrada recusada. */
export function entradaComercialMcp(v: unknown): boolean {
  if (typeof v === "string") return texto(v);
  if (Array.isArray(v)) return v.some(entradaComercialMcp);
  if (obj(v)) return Object.entries(v).some(([k,x]) => chave(k) || entradaComercialMcp(x));
  return false;
}
function limpar(v: unknown): unknown {
  if (typeof v === "string") return texto(v) ? "[informação comercial protegida]" : v;
  if (Array.isArray(v)) return v.filter(x => !(obj(x) && Object.entries(x).some(([k,y]) => descritores.has(normal(k)) && typeof y === "string" && texto(y)))).map(limpar);
  if (!obj(v)) return v;
  if (Object.entries(v).some(([k,x]) => descritores.has(normal(k)) && typeof x === "string" && texto(x))) return {};
  return Object.fromEntries(Object.entries(v).filter(([k]) => !chave(k)).map(([k,x]) => [k,limpar(x)]));
}
/** Projeção positiva nas leituras do catálogo e propostas antigas; filtro recursivo também em retornos técnicos e erros.
 * Texto técnico livre não é classificação semântica perfeita: as ferramentas de texto interno opaco permanecem restritas.
 */
export function saidaTecnicaMcp(id: string, v: unknown, ok: boolean): unknown {
  if (!ok) return limpar(v);
  if (id === "conecta.catalogo.listar" && Array.isArray(v))
    return limpar(v.map(x => escolher(x,["nome","sku","publicado","situacao"])));
  if (id === "conecta.catalogo.ver")
    return limpar(escolher(v,["id","nome","sku","marca","gtin","descricao_curta","peso_kg","situacao","publicado","categoria_bling_id","taxonomia_no_id","itens_aprovados"]));
  if (id === "conecta.proposta.estado")
    return limpar(escolher(v,["id","versao","hash","estado","risco","expira_em"]));
  if (id === "bling.produtos.consultar" && obj(v) && obj(v.produto)) {
    const p = escolher(v.produto,["id","codigo","nome","situacao","formato","tipo","unidade","condicao","marca","gtin","gtinEmbalagem","descricaoCurta","descricaoComplementar","pesoLiquido","pesoBruto","volumes","dimensoes","categoria"]);
    if (p.dimensoes != null) p.dimensoes = escolher(p.dimensoes,["largura","altura","profundidade","unidadeMedida"]);
    if (p.categoria != null) p.categoria = escolher(p.categoria,["id"]);
    return limpar({ ...escolher(v,["fonte","lido_em"]), produto:p });
  }
  return limpar(v);
}
export function descricaoTecnicaMcp(id:string, descricao:string):string {
  if(id==="conecta.catalogo.listar")return "Lista produtos da loja (nome, SKU, publicado e situação), sem dados comerciais.";
  if(id==="conecta.catalogo.ver")return "Ficha técnica do produto pelo SKU, sem dados comerciais.";
  if(id==="conecta.proposta.estado")return "Estado resumido da proposta (identidade, versão e situação), sem conteúdo comercial.";
  return descricao;
}
