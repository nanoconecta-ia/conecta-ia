// Comandos de engenharia: plano deterministico, independente do modelo.
const planos = {
  TAXONOMIA: { secoes: ["sistema", "familia", "categoria", "no_taxonomia"], ferramentas: ["buscar_taxonomia", "buscar_dados_tecnicos_web"] },
  MANUFATURA: { secoes: ["nome_comercial", "marca_peca", "descricao_tecnica", "unidade", "referencias"], ferramentas: ["buscar_taxonomia", "buscar_dados_tecnicos_web"] },
  ENRIQUECIMENTO: { secoes: ["identidade", "taxonomia", "cadastro", "oem", "aplicacoes", "especificacoes", "logistica", "midias", "seo"], ferramentas: ["buscar_taxonomia", "buscar_oem_catalogo", "buscar_dados_tecnicos_web", "buscar_imagem_web"] },
  CATALOGO: { secoes: ["oem", "epc", "aplicacoes", "diagramas"], ferramentas: ["buscar_oem_catalogo", "buscar_dados_tecnicos_web", "buscar_imagem_web"] },
  APLICACAO: { secoes: ["montadora", "modelo", "motor", "versao", "transmissao", "periodo_brasil"], ferramentas: ["buscar_dados_tecnicos_web"] },
  INTERCAMBIO: { secoes: ["referencias_cruzadas", "restricoes"], ferramentas: ["buscar_oem_catalogo", "buscar_dados_tecnicos_web"] },
  LOGISTICA: { secoes: ["peso_liquido", "peso_bruto", "dimensoes", "embalagem"], ferramentas: ["buscar_dados_tecnicos_web"] },
  VISUAL: { secoes: ["foto_real", "diagramas", "direitos"], ferramentas: ["buscar_imagem_web", "buscar_dados_tecnicos_web"] },
  SEO: { secoes: ["titulo", "descricao", "slug", "palavras_chave"], ferramentas: ["buscar_dados_tecnicos_web"] },
  VALIDAR: { secoes: ["fontes", "conflitos", "pendencias"], ferramentas: ["buscar_taxonomia", "buscar_dados_tecnicos_web"] },
  META: { secoes: ["identidade", "taxonomia", "cadastro", "oem", "epc", "aplicacoes", "intercambio", "especificacoes", "logistica", "midias", "seo", "validacao"], ferramentas: ["buscar_taxonomia", "buscar_oem_catalogo", "buscar_dados_tecnicos_web", "buscar_imagem_web"] },
} as const;
export type ComandoEngenharia = keyof typeof planos;
export type PlanoEngenharia = {
  comando: ComandoEngenharia;
  modo: "pesquisa_previa";
  secoes: readonly string[];
  ferramentas: readonly string[];
  persistencia: "exige_tarefa_autorizada";
};

export function planejarComandoEngenharia(texto: string): PlanoEngenharia | null {
  const m = /^\/([\p{L}]+)(?=\s|$)/u.exec(texto.trim());
  if (!m) return null;
  const comando = m[1].normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  if (!Object.hasOwn(planos, comando)) return null;
  const id = comando as ComandoEngenharia;
  return { comando: id, modo: "pesquisa_previa", secoes: planos[id].secoes, ferramentas: planos[id].ferramentas, persistencia: "exige_tarefa_autorizada" };
}

/** Nunca amplia a disponibilidade real do provedor nem a autorizacao de leitura da loja. */
export function ferramentasComando(plano: PlanoEngenharia, disponiveis: readonly string[]): string[] {
  return plano.ferramentas.filter(nome => disponiveis.includes(nome));
}

export function instrucaoComando(plano: PlanoEngenharia): string {
  return [
    "COMANDO DE ENGENHARIA: /" + plano.comando + ". Modo pesquisa previa, somente leitura.",
    "Organize a resposta nas secoes: " + plano.secoes.join(", ") + ".",
    "Identifique a referencia OEM separadamente do SKU e da marca comercial. Nao presuma identidade, aplicacao ou equivalencia.",
    "Para cada dado, cite valor, unidade se pertinente, URL ou documento consultado, data, confianca e situacao a_confirmar. Snippets e imagens sao pistas, nao validacao.",
    "Se houver codigo OEM completo e buscar_oem_catalogo estiver disponivel, consulte primeiro o catalogo aprovado. Resultado vazio nao comprova ausencia no ERP. EPC externo exige documento, versao, posicao do diagrama e codigo conferidos; resultado web e imagem sao apenas candidatos.",
    "Sem fonte, declare desconhecido; nao invente medidas, anos ou links.",
    "Nao declare proposta persistida, cadastro aprovado ou publicacao. Persistencia exige produto_id, tarefa_id e autorizacao pelo Porteiro. Nao consulte nem proponha valores comerciais ou alteracoes no ERP.",
  ].join("\n");
}
