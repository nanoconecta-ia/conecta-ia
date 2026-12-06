// Contratos das ferramentas do Nano.ia (Tool Registry do agente). Fonte única do que cada ferramenta pode ler/gravar,
// com que risco e se exige aprovação. NÃO executa nada: só descreve e é conferido por teste contra o código real
// (ia/ferramentas.ts e bling_ferramentas.ts). "planejada" = ainda não existe; não conta como funcionalidade pronta.
import { FERRAMENTAS as FERRAMENTAS_BLING, type Risco } from "../bling_ferramentas.ts";

export type Escopo = "admin" | "publico";
export type Operacao = "leitura" | "proposta" | "escrita_erp" | "externa";
export type Estado = "implementada" | "planejada" | "suspensa_reserva";

export interface Contrato {
  nome: string;
  escopo: Escopo;
  operacao: Operacao;
  risco: Risco;
  estado: Estado;
  descricao: string;
  /** Tabelas lidas (com o filtro que torna a leitura segura). */
  le: string[];
  /** Tabelas/RPCs gravadas. Proposta sempre grava `a_confirmar`; nada aprova sozinho. */
  grava: string[];
  /** Campos de entrada obrigatórios (ex.: fonte). */
  obrigatorios: string[];
  aprovacaoHumana: boolean;
  idempotencyKey: boolean;
  /** Ferramenta do catálogo fechado do Bling usada por trás (bling_ferramentas.ts), quando houver. */
  ferramentaBling?: string;
  /** Fase da Ordem Mestra em que passa a existir (apenas planejadas). */
  fase?: 1 | 2 | 3 | 4 | 5;
}

const L = (nome: string, descricao: string, le: string[], extra: Partial<Contrato> = {}): Contrato => ({
  nome, escopo: "admin", operacao: "leitura", risco: "LOW", estado: "implementada", descricao, le, grava: [],
  obrigatorios: [], aprovacaoHumana: false, idempotencyKey: false, ...extra,
});
const P = (nome: string, descricao: string, grava: string[], obrigatorios: string[]): Contrato => ({
  nome, escopo: "admin", operacao: "proposta", risco: "LOW", estado: "implementada", descricao, le: ["produtos"], grava,
  obrigatorios, aprovacaoHumana: true, // a proposta só vira dado depois que o lojista aprova na Fila
  idempotencyKey: false,
});

export const CONTRATOS: readonly Contrato[] = [
  // ---- Agente administrativo (JWT do lojista; leitura pela RLS do usuário) — IMPLEMENTADAS ----
  L("resumo_loja", "Totais da loja.", ["produtos (loja)", "produto_enriquecimento (a_confirmar)"]),
  L("diagnostico_ia", "Estado da IA da loja (provedores sem segredo, últimos turnos com request_id, categoria de erro e latência).", ["loja_chaves_ia (sem chave)", "mensagens.metadados"]),
  L("listar_produtos", "Lista produtos da loja (nome, SKU, preço, estoque, publicado).", ["produtos (loja)"]),
  L("ver_produto", "Detalhe de um produto e o que falta para publicar.", ["produtos (loja)", "produto_enriquecimento (aprovado)"], { obrigatorios: ["sku"] }),
  L("itens_pendentes", "Enriquecimentos aguardando aprovação.", ["produto_enriquecimento (a_confirmar)"]),
  L("buscar_oem_catalogo", "Consulta por OEM no catálogo técnico aprovado; escopo da loja, sem escrita ou homologação automática.", ["rpc dna_por_codigo_oem (somente aprovados, loja autenticada)"], { obrigatorios: ["codigo"] }),
  L("buscar_taxonomia", "Busca nós da taxonomia.", ["taxonomia_nos"], { obrigatorios: ["texto"] }),
  L("status_bling", "Estado da conexão e da última sincronização (não consulta o Bling).", ["bling_conexoes (status, ultimo_sync_ok_em, ultimo_erro)"]),
  L("listar_plugins", "Plugins ativos da loja.", ["loja_plugins"]),
  L("chamar_plugin", "Chama plugin tipo api, ativo, capacidade declarada, risco LOW. Retorno é dado a conferir.", ["loja_plugins"], { operacao: "externa", obrigatorios: ["plugin", "capacidade"] }),
  { ...P("propor_enriquecimento", "Propõe valor de campo de enriquecimento.", ["rpc enriquecimento_propor → produto_enriquecimento"], ["sku", "campo", "valor", "fonte"]), estado:"suspensa_reserva" },
  { ...P("propor_codigo", "Propõe código de referência (nunca sku).", ["rpc codigo_propor → produto_codigos"], ["sku", "tipo", "valor", "fonte"]), estado:"suspensa_reserva" },
  { ...P("propor_aplicacao", "Propõe aplicação veicular de uma versão de veículo, validada por aplicacoes/regras_aplicacao.ts.", ["rpc aplicacao_propor → produto_aplicacoes"], ["sku", "marca_veiculo", "modelo", "motorizacao", "tipo_ano", "base", "fonte_tipo", "fonte_data"]), estado:"suspensa_reserva" },
  L("buscar_dados_tecnicos_web", "Pesquisa textual pública com links e resumos candidatos, sem validar automaticamente especificações.", [], { operacao: "externa", obrigatorios: ["consulta"] }),
  L("buscar_imagem_web", "Busca imagens candidatas (não grava).", [], { operacao: "externa", obrigatorios: ["consulta"] }),
  { ...P("propor_imagem", "Propõe imagem https; nasce aprovada=false.", ["rpc imagem_propor → produto_imagens"], ["sku", "url"]), estado:"suspensa_reserva" },
  L("bling_categorias", "Lista as categorias do Bling agora (leitura em tempo real; não grava).", ["Bling (categorias, leitura)"], { operacao: "externa" }),
  { ...P("bling_propor_categoria", "Prepara a PROPOSTA de criar categoria no Bling (confere duplicidade e pai); o Bling só é tocado pelo executor, depois da aprovação.", ["rpc agente_proposta_criar → agente_propostas (versão exata, aprovação humana)"], ["nome"]), risco: "MEDIUM", ferramentaBling: "bling.categorias.criar" },
  { ...P("bling_propor_reativar_produto", "Prepara a PROPOSTA de reativar produto excluído/inativo no Bling (confere que não há outro ativo com o mesmo código/GTIN); só o executor grava, depois da aprovação.", ["rpc agente_proposta_criar → agente_propostas (versão exata, aprovação humana)"], ["bling_id"]), risco: "MEDIUM", ferramentaBling: "bling.produtos.alterar" },
  { ...P("bling_propor_ajuste_produto", "Prepara a PROPOSTA de atualizar nome, marca, GTIN, descrições, peso e medidas de produto ativo no Bling, com fonte; nunca preço, custo, estoque, fornecedor, SKU ou fiscal.", ["rpc agente_proposta_criar → agente_propostas (versão exata, aprovação humana)"], ["sku", "campos", "fonte"]), risco: "MEDIUM", ferramentaBling: "bling.produtos.alterar" },
  { ...P("bling_propor_cadastro_produto", "Prepara a PROPOSTA de cadastrar produto NOVO no Bling (rascunho validado, com fonte; confere código/GTIN no espelho e no Bling; fiscal fica a confirmar; um cadastro novo por vez no piloto); a criação real segue desligada e só o executor grava, depois da aprovação.", ["rpc agente_proposta_criar → agente_propostas (versão exata, aprovação humana)"], ["rascunho", "fonte"]), risco: "MEDIUM", ferramentaBling: "bling.produtos.criar" },
  { ...P("bling_propor_alterar_preco", "Prepara a PROPOSTA de trocar o PREÇO DE VENDA de produto ativo (diferença calculada pelo servidor a partir do espelho e conferida no Bling; nunca custo, compra, margem, fornecedor nem fiscal); a execução real não é suportada e só uma pessoa aprova.", ["rpc agente_proposta_criar → agente_propostas (versão exata, aprovação humana)"], ["sku", "preco_novo", "motivo"]), risco: "MEDIUM", ferramentaBling: "bling.produtos.alterar_preco" },
  { ...P("bling_propor_trocar_categoria", "Prepara a PROPOSTA de trocar a categoria de produtos no Bling a partir de sugestões já aprovadas; o Bling só é tocado pelo executor, depois da aprovação.", ["rpc agente_proposta_criar → agente_propostas (versão exata, aprovação humana)"], ["skus"]), risco: "MEDIUM", ferramentaBling: "bling.produtos.alterar" },

  // ---- Agente público (vitrine). Hoje determinístico por palavras-chave (vitrine-assistente), sem LLM ----
  { nome: "publico.consultar_produto_publicado", escopo: "publico", operacao: "leitura", risco: "LOW", estado: "implementada",
    descricao: "Preço, estoque, marca, códigos e aplicações APROVADOS de produto publicado de loja ativa; sem confirmação, leva ao WhatsApp.",
    le: ["produtos (publicado, loja ativa)", "produto_enriquecimento (aprovado)", "produto_codigos (aprovado)", "produto_aplicacoes (aprovado)"],
    grava: [], obrigatorios: ["slug", "sku"], aprovacaoHumana: false, idempotencyKey: false },
  { nome: "publico.encaminhar_whatsapp", escopo: "publico", operacao: "leitura", risco: "LOW", estado: "implementada",
    descricao: "Monta link wa.me com nome e SKU do produto (não envia nada).", le: ["lojas (whatsapp)"], grava: [],
    obrigatorios: ["slug", "sku"], aprovacaoHumana: false, idempotencyKey: false },

  // ---- Planejadas (Ordem Mestra). Não existem no código; não declarar pronto ----
  { nome: "bling_consultar_produto", escopo: "admin", operacao: "leitura", risco: "LOW", estado: "planejada", fase: 1,
    descricao: "Consulta AO VIVO um produto no Bling (prova operacional da Fase 1), via Policy Engine e auditoria.",
    le: ["bling (ao vivo)"], grava: ["auditoria"], obrigatorios: ["sku ou id"], aprovacaoHumana: false, idempotencyKey: false,
    ferramentaBling: "bling.produtos.obter" },
  { nome: "bling_listar_produtos", escopo: "admin", operacao: "leitura", risco: "LOW", estado: "planejada", fase: 1,
    descricao: "Lista produtos do Bling ao vivo com paginação e limite de taxa.", le: ["bling (ao vivo)"], grava: ["auditoria"],
    obrigatorios: [], aprovacaoHumana: false, idempotencyKey: false, ferramentaBling: "bling.produtos.listar" },
  { nome: "calcular_qualidade_cadastro", escopo: "admin", operacao: "leitura", risco: "LOW", estado: "planejada", fase: 2,
    descricao: "Índice de qualidade do cadastro e comparação antes/depois.", le: ["produtos", "produto_enriquecimento"], grava: [],
    obrigatorios: ["sku"], aprovacaoHumana: false, idempotencyKey: false },
  { nome: "gerar_seo_produto", escopo: "admin", operacao: "proposta", risco: "LOW", estado: "planejada", fase: 3,
    descricao: "Propõe título/descrição/metadados SEO só com fatos aprovados.", le: ["produtos", "produto_enriquecimento (aprovado)"],
    grava: ["seo_propostas (a criar)"], obrigatorios: ["sku"], aprovacaoHumana: true, idempotencyKey: false },
  { nome: "gerar_feed_merchant", escopo: "admin", operacao: "proposta", risco: "MEDIUM", estado: "planejada", fase: 4,
    descricao: "Prepara feed do Google Merchant Center; envio é conector separado e aprovado.", le: ["produtos publicados"],
    grava: ["feeds (a criar)"], obrigatorios: [], aprovacaoHumana: true, idempotencyKey: true },
  { nome: "propor_campanha", escopo: "admin", operacao: "proposta", risco: "HIGH", estado: "planejada", fase: 4,
    descricao: "Propõe campanha/anúncios/orçamento. Publicar ou alterar orçamento exige autorização específica.", le: ["produtos publicados"],
    grava: ["campanhas_propostas (a criar)"], obrigatorios: ["objetivo"], aprovacaoHumana: true, idempotencyKey: true },
  { nome: "bling_alterar_produto_campo_autorizado", escopo: "admin", operacao: "escrita_erp", risco: "MEDIUM", estado: "planejada", fase: 2,
    descricao: "Grava no Bling SÓ campo autorizado da matriz, com aprovação, idempotency_key e leitura de confirmação.",
    le: ["bling (ao vivo)"], grava: ["bling (campo autorizado)", "auditoria"], obrigatorios: ["sku", "campo", "valor", "aprovacao_id", "idempotency_key"],
    aprovacaoHumana: true, idempotencyKey: true, ferramentaBling: "bling.produtos.alterar" },
];

/** Tabelas que o agente PÚBLICO nunca pode ler (custos, segredos, dados internos, outras áreas administrativas). */
export const PROIBIDAS_AO_PUBLICO = [
  "bling_conexoes", "bling_credenciais", "loja_chaves_ia", "loja_mcp_chaves", "loja_plugins", "auditoria", "usuarios_loja",
  "produto_fiscal", "fiscal_log", "sync_erros", "sync_eventos", "enriquecimento_tarefas", "restricoes_loja", "restricoes_plataforma_uf",
];

export const contratoDe = (nome: string): Contrato | undefined => CONTRATOS.find((c) => c.nome === nome);

/** Valida a coerência interna de um contrato; devolve a lista de violações (vazia = ok). Usado pelo teste e por futuros registros. */
export function validarContrato(c: Contrato): string[] {
  const v: string[] = [];
  if (c.operacao === "proposta" && !c.obrigatorios.some((o) => o === "fonte" || o.startsWith("fonte_")) && c.nome.startsWith("propor_") && c.nome !== "propor_imagem" && c.nome !== "propor_campanha")
    v.push(`${c.nome}: proposta sem "fonte" obrigatória`);
  if (c.operacao === "proposta" && !c.aprovacaoHumana) v.push(`${c.nome}: proposta precisa de aprovação humana`);
  if (c.operacao === "escrita_erp") {
    if (!c.aprovacaoHumana || !c.idempotencyKey) v.push(`${c.nome}: escrita no ERP exige aprovação e idempotency_key`);
    if (c.risco === "LOW") v.push(`${c.nome}: escrita no ERP não pode ser LOW`);
    if (c.estado === "implementada") v.push(`${c.nome}: escrita no ERP não pode estar implementada sem teste, mock e autorização`);
  }
  if ((c.risco === "HIGH" || c.risco === "CRITICAL") && !c.aprovacaoHumana) v.push(`${c.nome}: risco ${c.risco} exige aprovação`);
  if (c.escopo === "publico") {
    if (c.risco !== "LOW") v.push(`${c.nome}: ferramenta pública deve ser LOW`);
    if (c.operacao === "escrita_erp" || c.operacao === "proposta") v.push(`${c.nome}: agente público não escreve nem propõe`);
    for (const t of c.le) if (PROIBIDAS_AO_PUBLICO.some((p) => t.startsWith(p))) v.push(`${c.nome}: lê tabela proibida ao público (${t})`);
  }
  if (c.estado === "planejada" && c.fase === undefined) v.push(`${c.nome}: planejada sem fase`);
  if (c.ferramentaBling) {
    const fb = FERRAMENTAS_BLING.find((f) => f.nome === c.ferramentaBling);
    if (!fb) v.push(`${c.nome}: ferramenta Bling inexistente (${c.ferramentaBling})`);
    else if (c.operacao === "escrita_erp" && fb.ativa) v.push(`${c.nome}: ferramenta Bling de escrita está ativa`);
  }
  return v;
}
