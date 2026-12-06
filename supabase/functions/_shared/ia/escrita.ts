// Ferramentas de ESCRITA do agente: tudo entra como "a_confirmar", com fonte e data; nada é aprovado sozinho.
// Usam o cliente de service_role (passado pelo chamador) porque gravam fora do que a RLS do usuário permite.
// Cada RPC confere, no banco, que o produto pertence à loja (defesa em profundidade além da checagem aqui).
export const CAMPOS_ENRIQUECIMENTO = [
  "marca_peca", "descricao_curta", "descricao_longa", "peso_kg", "dimensoes", "categoria_sugerida", "ncm_sugerido",
  // Loja virtual / site ligado ao Bling (issue #166): busca, SEO. Especificações técnicas vão como "espec:<campo>" (ver abaixo).
  "tags", "seo_titulo", "seo_descricao",
] as const;
/** Especificação técnica / campo customizado do ERP: "espec:" + nome do campo normalizado (a-z, 0-9, _), ex.: espec:diametro_externo_mm. */
export const CAMPO_ESPEC = /^espec:[a-z0-9_]{2,30}$/;
const CAMPOS_TEXTO_SEO = new Set(["seo_titulo", "seo_descricao", "descricao_curta", "descricao_longa", "tags"]);
export const campoEnriquecimentoValido = (c: string) => (CAMPOS_ENRIQUECIMENTO as readonly string[]).includes(c) || CAMPO_ESPEC.test(c);
/** Limites por campo (o que vai para o site precisa caber nos campos do ERP/loja). null = ok; texto = motivo da recusa. */
export function problemaNoValor(campo: string, valor: unknown): string | null {
  const t = typeof valor === "string" ? valor.trim() : typeof valor === "number" ? String(valor) : "";
  if (campo === "tags") { const tags = t.split(",").map((x) => x.trim()).filter(Boolean); return !tags.length ? "Informe ao menos uma tag." : tags.length > 20 ? "No máximo 20 tags." : tags.some((x) => x.length > 40) ? "Cada tag deve ter até 40 caracteres." : null; }
  if (campo === "seo_titulo") return t.length < 10 || t.length > 70 ? "Título SEO deve ter de 10 a 70 caracteres." : null;
  if (campo === "seo_descricao") return t.length < 50 || t.length > 160 ? "Descrição SEO deve ter de 50 a 160 caracteres." : null;
  if (CAMPO_ESPEC.test(campo)) return !t || t.length > 200 ? "Especificação deve ter de 1 a 200 caracteres." : null;
  return null;
}
export const TIPOS_CODIGO = ["oem", "fabricante", "ean", "similar", "substituto", "antigo"] as const; // "sku" é do Bling, o agente não propõe

import { urlImagemSegura, type ImagemInspecionada, type ResultadoImagem } from "../busca_segura/imagem_original.ts";
import { validarAplicacao, validarConfrontoFisico, type BaseAplicacao, type Fonte, type PropostaAplicacao, type TipoAno, type TipoFonte } from "../aplicacoes/regras_aplicacao.ts";
import { validarTextoSeo } from "../aplicacoes/regras_seo.ts";

// deno-lint-ignore no-explicit-any
export interface AdminRpc { contratoAplicacaoEstruturada?:()=>boolean; resolverProdutoReservado?: (loja:string,sku:string)=>Promise<{id:string|null;erro?:string}>; rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>; from: (t: string) => any }

const txt = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const conf = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 1 ? v : null);

/** O gateway MCP fornece um resolvedor autenticado, sem fallback para SKU.
 * Fluxos internos legados permanecem separados e não podem alegar reserva. */
async function resolverProdutoProposta(admin:AdminRpc,lojaId:string,sku:string,e:Record<string,unknown>):Promise<{id:string|null;erro?:string}> {
  try {
    if(admin.resolverProdutoReservado) return await admin.resolverProdutoReservado(lojaId,sku);
    if(e.tarefa_id!=null||e.tentativa!=null) return {id:null,erro:"Reserva exige gateway MCP autenticado."};
    const {data,error}=await admin.from("produtos").select("id,sku,situacao,bling_id").eq("loja_id",lojaId).eq("sku",sku).maybeSingle();
    if(error||!data?.id||data.situacao!=="A"||typeof data.bling_id!=="string"||!data.bling_id.trim()||data.sku!==sku)
      return {id:null,erro:"Produto não encontrado ou identidade ativa ambígua nesta loja."};
    if((e.produto_id!=null&&e.produto_id!==data.id)||(e.bling_id!=null&&String(e.bling_id)!==data.bling_id))
      return {id:null,erro:"Identidade física divergente."};
    return {id:data.id};
  } catch { return {id:null,erro:"Identidade do produto indisponível; proposta não enviada."}; }
}

/** Verifica se há mais de um produto ATIVO com o mesmo bling_id na loja — ambiguidade que impede escrita segura. */
export async function verificarAmbiguidade(admin: AdminRpc, lojaId: string, produtoId: string): Promise<{ ambiguo: boolean; motivo?: string }> {
  try {
    const { data: produto } = await admin.from("produtos").select("bling_id").eq("id", produtoId).eq("loja_id", lojaId).maybeSingle();
    if (!produto?.bling_id) return { ambiguo: false };
    const { data: ativos } = await admin.from("produtos").select("id").eq("loja_id", lojaId).eq("bling_id", produto.bling_id).eq("situacao", "A");
    if (Array.isArray(ativos) && ativos.length > 1) return { ambiguo: true, motivo: `${ativos.length} produtos ativos com bling_id=${produto.bling_id}` };
    return { ambiguo: false };
  } catch { return { ambiguo: false }; }
}

export async function proporEnriquecimento(admin: AdminRpc, lojaId: string, e: Record<string, unknown>): Promise<unknown> {
  const sku = txt(e.sku, 80), campo = txt(e.campo, 40), fonte = txt(e.fonte, 400);
  if (!sku) return { erro: "Informe o SKU do produto." };
  if (!campoEnriquecimentoValido(campo)) return { erro: `Campo não reconhecido. Use um de: ${CAMPOS_ENRIQUECIMENTO.join(", ")} ou espec:<campo> para especificação técnica.` };
  if (!fonte) return { erro: "Informe a fonte (URL ou documento) de onde veio o dado. Sem fonte, não posso propor." };
  if (e.valor == null || e.valor === "") return { erro: "Informe o valor proposto." };
  const problema = problemaNoValor(campo, e.valor);
  if (problema) return { erro: problema };
  const identidade=await resolverProdutoProposta(admin,lojaId,sku,e);
  const produtoId=identidade.id;
  if(!produtoId)return {erro:identidade.erro??"Identidade do produto não confirmada."};
  if (CAMPOS_TEXTO_SEO.has(campo)) {
    // Texto que vai ao site só pode citar aplicações e códigos já APROVADOS deste produto; "original/genuína/homologada" nunca, sem prova.
    const apps = await listar(admin.from("produto_aplicacoes").select("modelo, motorizacao, ano_inicial, ano_final").eq("produto_id", produtoId).eq("status", "aprovado"));
    const cods = await listar(admin.from("produto_codigos").select("valor").eq("produto_id", produtoId).eq("status", "aprovado"));
    const r = validarTextoSeo(String(e.valor), {
      sku, codigosAprovados: cods.map((c) => String(c?.valor ?? "")).filter(Boolean),
      aplicacoesAprovadas: apps.map((a) => ({ marca: "", modelo: String(a?.modelo ?? ""), motor: a?.motorizacao ?? null, ano_inicial: a?.ano_inicial ?? null, ano_final: a?.ano_final ?? null })),
    });
    if (!r.ok) return { erro: `Texto recusado: ${r.bloqueios.map((b) => b.mensagem).join(" ")}`, bloqueios: r.bloqueios };
  }
  const { error } = await admin.rpc("enriquecimento_propor", { p_loja: lojaId, p_produto: produtoId, p_campo: campo, p_valor: JSON.stringify(e.valor), p_fonte: fonte, p_confianca: conf(e.confianca) });
  if (error) return { erro: "Não foi possível registrar a proposta (talvez já exista um valor aprovado para este campo)." };
  return { ok: true, status: "a_confirmar", aviso: "Entrou na fila de aprovação. O lojista decide." };
}

export async function proporCodigo(admin: AdminRpc, lojaId: string, e: Record<string, unknown>): Promise<unknown> {
  const sku = txt(e.sku, 80), tipo = txt(e.tipo, 20), valor = txt(e.valor, 120), fonte = txt(e.fonte, 400);
  if (!sku || !valor) return { erro: "Informe o SKU e o código." };
  if (!(TIPOS_CODIGO as readonly string[]).includes(tipo)) return { erro: `Tipo não reconhecido. Use um de: ${TIPOS_CODIGO.join(", ")}.` };
  if (!fonte) return { erro: "Informe a fonte de onde veio o código." };
  const identidade=await resolverProdutoProposta(admin,lojaId,sku,e);
  const produtoId=identidade.id;
  if(!produtoId)return {erro:identidade.erro??"Identidade do produto não confirmada."};
  const { error } = await admin.rpc("codigo_propor", { p_loja: lojaId, p_produto: produtoId, p_tipo: tipo, p_valor: valor, p_fonte: fonte, p_confianca: conf(e.confianca) });
  if (error) return { erro: "Não foi possível registrar o código (talvez já exista)." };
  return { ok: true, status: "a_confirmar" };
}

export const TIPOS_FONTE: readonly TipoFonte[] = ["catalogo_fabricante", "manual_montadora", "cruzamento_codigo_oem", "catalogo_distribuidor", "nota_fiscal", "anuncio_marketplace", "outra"];
export const BASES: readonly BaseAplicacao[] = ["versao_do_veiculo", "somente_motor", "somente_modelo", "referencia_cruzada_similar"];
export const TIPOS_ANO: readonly TipoAno[] = ["importacao_brasil", "comercializacao_brasil", "ano_modelo_crlv", "fabricacao", "lancamento_mundial"];
export const REGIMES = ["importado", "ckd", "skd", "nacional"] as const;
const hojeIso = () => new Date().toISOString().slice(0, 10);
const noLista = <T extends string>(lista: readonly T[], v: unknown): T | null => (typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : null);
/** Leitura tolerante: se a consulta falhar, devolve lista vazia (o lado seguro: nada aprovado, nada para cruzar). */
// deno-lint-ignore no-explicit-any
async function listar(consulta: any): Promise<any[]> { try { const r = await consulta; return Array.isArray(r?.data) ? r.data : []; } catch { return []; } }

/** Aplicação veicular: o agente precisa trazer a VERSÃO do veículo, um tipo de ano, a base da afirmação e uma fonte com localizador e data.
 *  A trava é o validador (aplicacoes/regras_aplicacao.ts), não o prompt. O agente só propõe: entra a_confirmar, com confiança limitada. */
export async function proporAplicacao(admin: AdminRpc, lojaId: string, e: Record<string, unknown>): Promise<unknown> {
  const sku = txt(e.sku, 80);
  if (!sku) return { erro: "Informe o SKU." };
  const identidade=await resolverProdutoProposta(admin,lojaId,sku,e);
  const produtoId=identidade.id;
  if(!produtoId)return {erro:identidade.erro??"Identidade do produto não confirmada."};
  // A pausa e uma trava de seguranca: nem mesmo a proposta pode contornar o porteiro.
  const { data: automacao, error: falhaAutomacao } = await admin.from("produto_automacao")
    .select("pausado").eq("loja_id", lojaId).eq("produto_id", produtoId).maybeSingle();
  if (falhaAutomacao) return { erro: "Estado da automação indisponível; proposta não enviada." };
  if (automacao?.pausado === true) return { erro: "Produto com automação pausada: somente consulta, sem proposta." };
  const ambiguidade = await verificarAmbiguidade(admin, lojaId, produtoId);
  if (ambiguidade.ambiguo) return { erro: `Seleção ambígua: ${ambiguidade.motivo}. Resolva a duplicidade antes de propor aplicação.`, bloqueios: [{ codigo: "duplicata_ativa_bling_id", mensagem: ambiguidade.motivo! }] };
  const codigos = await listar(admin.from("produto_codigos").select("tipo, valor").eq("produto_id", produtoId).eq("status", "aprovado"));
  const valores = (t: string) => codigos.filter((c) => c?.tipo === t && typeof c.valor === "string").map((c) => c.valor as string);
  const fonte: Fonte = {
    tipo: noLista(TIPOS_FONTE, e.fonte_tipo) ?? "outra", url: txt(e.fonte_url, 600) || null, documento: txt(e.fonte_documento ?? e.fonte, 400) || null,
    data: txt(e.fonte_data, 10), codigo_conferido: txt(e.codigo_conferido, 80) || null,
  };
  const ini = Number.isInteger(e.ano_inicial) ? e.ano_inicial as number : null, fim = Number.isInteger(e.ano_final) ? e.ano_final as number : null;
  const proposta: PropostaAplicacao = {
    loja_id: lojaId, sku, base: noLista(BASES, e.base) ?? "somente_modelo", fontes: [fonte], declara_genuina: e.declara_genuina === true,
    veiculo: { marca: txt(e.marca_veiculo, 60), modelo: txt(e.modelo, 80), motor: txt(e.motorizacao, 60), ano_inicial: ini, ano_final: fim, em_producao: e.em_producao === true,
      tipo_ano: noLista(TIPOS_ANO, e.tipo_ano), regime: noLista(REGIMES, e.regime), versao: txt(e.versao, 80) || null },
  };
  const r = validarAplicacao(proposta, { loja_id: lojaId, sku, oem: valores("oem"), fabricante: valores("fabricante"), marca_tipo: "desconhecido" }, { acao: "propor", ator: "agente", hoje: hojeIso() });
  if (!r.ok) return { erro: `Aplicação recusada: ${r.bloqueios.map((b) => b.mensagem).join(" ")}`, bloqueios: r.bloqueios };
  const v = proposta.veiculo;
  // Apenas dados tecnicos individualmente APROVADOS no Conecta valem como atributos
  // do item fisico. O texto do Bling, fotos e EPC de outra peca nao homologam o SKU.
  const atributos = await listar(admin.from("produto_enriquecimento").select("campo, valor")
    .eq("produto_id", produtoId).eq("status", "aprovado"));
  const valor = (campo: string): string | null => {
    const achado = atributos.find((a) => a?.campo === campo)?.valor;
    return typeof achado === "string" || typeof achado === "number" ? String(achado).trim() : null;
  };
  const inteiro = (texto: string | null) => {
    if (!texto) return null;
    const n = Number(texto.replace(/[^0-9]/g, ""));
    return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
  };
  const confronto = validarConfrontoFisico({
    codigo_motor: valor("espec:codigo_motor"), valvulas: inteiro(valor("espec:valvulas")),
    euro: inteiro(valor("espec:norma_euro")),
  }, v.motor + " " + (v.versao ?? ""));
  if (confronto.estado === "divergente") return {
    erro: "Aplicação recusada por divergência com a configuração física aprovada do SKU.",
    bloqueios: confronto.bloqueios,
  };
  // Contrato C2 só é negociado pelo adaptador após confirmar a reserva no banco.
  // Campos adicionais nunca são descartados silenciosamente no contrato legado.
  const desejaEstruturada=["fonte_id","mercado","tipo_codigo"].some(k=>Object.prototype.hasOwnProperty.call(e,k))||(!!admin.resolverProdutoReservado&&Object.prototype.hasOwnProperty.call(e,"versao"));
  const estruturada=admin.contratoAplicacaoEstruturada?.()===true;
  if(desejaEstruturada&&!estruturada)return {erro:"Contrato C2 indisponível na reserva; aplicação não enviada."};
  if(estruturada){
    const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const exato=(x:unknown,max:number)=>typeof x==="string"&&x.length>0&&x===x.trim()&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
    const localizador=fonte.url??fonte.documento;
    if(typeof e.fonte_id!=="string"||!uuid.test(e.fonte_id)||e.mercado!=="BR"||e.tipo_codigo!=="oem"||
       !exato(e.marca_veiculo,60)||!exato(e.modelo,80)||!exato(e.motorizacao,60)||!exato(e.versao,80)||
       !exato(e.codigo_conferido,80)||!v.regime||proposta.base!=="versao_do_veiculo"||
       !["catalogo_fabricante","manual_montadora","cruzamento_codigo_oem"].includes(fonte.tipo)||
       !localizador||!exato(e.fonte_data,10)||
       (e.fonte_url!=null&&!exato(e.fonte_url,600))||(e.fonte_documento!=null&&!exato(e.fonte_documento,400))||
       (e.fonte!=null&&!exato(e.fonte,400))||
       (e.fonte_url!=null&&e.fonte_documento!=null)||
       (e.em_producao!=null&&typeof e.em_producao!=="boolean")||
       (e.confianca!=null&&conf(e.confianca)==null))
      return {erro:"Evidência C2 incompleta ou inválida: versão individual, OEM, fonte primária registrada e mercado BR obrigatórios."};
    const nivel=confronto.estado==="coerente"?r.nivel:"hipotese";
    const limite=nivel==="confirmavel"?0.7:0.4;
    const pedida=conf(e.confianca);
    const {data,error}=await admin.rpc("aplicacao_propor",{
      p_loja:lojaId,p_produto:produtoId,p_marca:v.marca,p_modelo:v.modelo,p_versao:v.versao,
      p_motorizacao:v.motor,p_ano_inicial:ini,p_ano_final:fim,p_em_producao:v.em_producao===true,
      p_tipo_ano:v.tipo_ano,p_regime:v.regime,p_base:proposta.base,p_mercado:"BR",p_tipo_codigo:"oem",
      p_codigo:fonte.codigo_conferido,p_fonte_id:e.fonte_id,p_fonte:localizador,p_fonte_data:fonte.data,
      p_confianca:pedida==null?limite:Math.min(pedida,limite)
    });
    if(error||data?.ok!==true||typeof data.aplicacao_id!=="string"||!uuid.test(data.aplicacao_id))
      return {erro:"Registro C2 não confirmado; consulte o histórico da tarefa."};
    return {ok:true,status:"a_confirmar",aplicacao_id:data.aplicacao_id,repetida:data.repetida===true,nivel,avisos:[...r.avisos,...(confronto.estado==="indeterminado"?["Confronto físico pendente: "+confronto.ausencias.join(", ")]:[])]};
  }
  const resumoFonte = [fonte.tipo, fonte.url ?? fonte.documento, fonte.data, `ano=${v.tipo_ano}`, `marca=${v.marca}`, v.regime ? `regime=${v.regime}` : null, fonte.codigo_conferido ? `codigo=${fonte.codigo_conferido}` : null, `base=${proposta.base}`].filter(Boolean).join(" | ").slice(0, 400);
  // Fonte forte sem confronto fisico completo ainda e hipotese: aguarda prova do SKU.
  const nivel = confronto.estado === "coerente" ? r.nivel : "hipotese";
  const limite = nivel === "confirmavel" ? 0.7 : 0.4; // mesmo validada, proposta nunca vira aprovacao
  const pedida = conf(e.confianca);
  const { error } = await admin.rpc("aplicacao_propor", { p_loja: lojaId, p_produto: produtoId, p_modelo: v.modelo, p_motorizacao: v.motor, p_ano_inicial: ini, p_ano_final: fim, p_fonte: resumoFonte, p_confianca: pedida == null ? limite : Math.min(pedida, limite) });
  if (error) return { erro: "Não foi possível registrar a aplicação." };
  return { ok: true, status: "a_confirmar", nivel, avisos: [...r.avisos, ...(confronto.estado === "indeterminado" ? ["Confronto físico pendente: " + confronto.ausencias.join(", ")] : [])] };
}

/** Verificação opcional da imagem (download no servidor, tipo real, dimensões, SHA-256). Sem ela, só a checagem estática do endereço (sem rede). */
export type VerificarImagem = (url: string) => Promise<ResultadoImagem>;

export async function proporImagem(admin: AdminRpc, lojaId: string, e: Record<string, unknown>, verificar?: VerificarImagem): Promise<unknown> {
  const sku = txt(e.sku, 80), url = txt(e.url, 600), origem = txt(e.origem, 200), pagina = txt(e.pagina, 600);
  if (!sku || !url) return { erro: "Informe o SKU e o endereço da imagem." };
  if (!/^https:\/\//i.test(url)) return { erro: "A imagem precisa ser um endereço https." };
  const segura = urlImagemSegura(url);
  if (!segura.ok) return { erro: segura.erro };
  const identidade=await resolverProdutoProposta(admin,lojaId,sku,e);
  const produtoId=identidade.id;
  if(!produtoId)return {erro:identidade.erro??"Identidade do produto não confirmada."};
  if(admin.resolverProdutoReservado){
    if(!verificar||!origem||!pagina||pagina===url||!urlImagemSegura(pagina).ok)return {erro:"Imagem em reserva exige verificação original, origem e página HTTPS distinta."};
    const v=await verificar(url);
    if(!v.ok)return {erro:v.erro};
    const i=v.imagem;
    const {data,error}=await admin.rpc("imagem_propor",{p_loja:lojaId,p_produto:produtoId,p_url:url,p_origem:origem,p_pagina:pagina,p_sha256:i.sha256,p_bytes:i.bytes,p_mime:i.mime,p_largura:i.largura_px,p_altura:i.altura_px});
    if(error||data?.ok!==true||!data?.midia_id)return {erro:"Não foi possível confirmar a proposta de imagem vinculada à tentativa."};
    return {ok:true,status:"a_confirmar",midia_id:data.midia_id,original:{sha256:i.sha256,bytes:i.bytes,mime:i.mime,largura_px:i.largura_px,altura_px:i.altura_px,editada:false},aviso:"Imagem ilustrativa pendente; identidade e direitos exigem revisão humana."};
  }
  let conferida: ImagemInspecionada | null = null;
  if (verificar) {
    const v = await verificar(url);
    if (!v.ok) return { erro: v.erro };
    conferida = v.imagem;
  }
  // cruzamento = o próprio SKU buscado (sinal disponível numa busca por texto; a Fila avisa que os direitos ainda não foram confirmados)
  const { error } = await admin.rpc("imagem_propor", { p_loja: lojaId, p_produto: produtoId, p_url: url, p_origem: origem || "busca_web", p_sku: sku, p_pagina: pagina || null });
  if (error) return { erro: "Não foi possível propor a imagem." };
  if (conferida) {
    // dimensões conferidas no arquivo original; best-effort (a proposta já existe e segue pendente de aprovação)
    try { await admin.from("produto_imagens").update({ largura_px: conferida.largura_px, altura_px: conferida.altura_px }).eq("loja_id", lojaId).eq("produto_id", produtoId).eq("url", url).eq("aprovada", false); } catch { /* sem dimensões na linha; o resultado abaixo as informa */ }
  }
  return { ok: true, status: "a_confirmar", aviso: "A imagem entrou pendente de aprovação na Fila; direitos de uso ainda não confirmados.",
    ...(conferida ? { original: { sha256: conferida.sha256, bytes: conferida.bytes, mime: conferida.mime, largura_px: conferida.largura_px, altura_px: conferida.altura_px, editada: false }, avisos: conferida.avisos } : { original: "nao_verificada" }) };
}


/** Bula vinculada à tentativa: nenhuma proposta substitui uma bula aprovada. */
export async function proporBulaReservada(admin:AdminRpc,lojaId:string,e:Record<string,unknown>):Promise<unknown>{
 const sku=txt(e.sku,80),fonte=txt(e.fonte,400);
 if(!admin.resolverProdutoReservado)return {erro:"Bula exige tarefa e tentativa autenticadas."};
 if(!sku||!fonte)return {erro:"Informe SKU e fonte documentada das medidas."};
 const identidade=await resolverProdutoProposta(admin,lojaId,sku,e);
 if(!identidade.id)return {erro:identidade.erro??"Identidade indisponível."};
 const m=e.medidas;
 if(!m||typeof m!=="object"||Array.isArray(m)||Object.keys(m).length<1||Object.keys(m).length>50)return {erro:"Informe de 1 a 50 medidas com valor e unidade."};
 for(const [k,v] of Object.entries(m)){
  if(!/^[a-z0-9_]{2,60}$/.test(k)||!v||typeof v!=="object"||typeof v.valor!=="number"||!Number.isFinite(v.valor)||!["mm","cm","m","g","kg","nm","bar","l","graus","un"].includes(v.unidade))return {erro:"Medida inválida: informe nome técnico, valor numérico e unidade."};
 }
 const contra=e.contraindicacoes??[];
 if(!Array.isArray(contra)||contra.length>30||contra.some(x=>typeof x!=="string"||!x.trim()||x.length>200))return {erro:"Contraindicações inválidas."};
 const {data,error}=await admin.rpc("bula_propor",{p_loja:lojaId,p_produto:identidade.id,p_medidas:m,p_contra:contra,p_fonte:fonte});
 if(error||data?.ok!==true)return {erro:"Não foi possível registrar a bula na tentativa."};
 return {ok:true,status:"rascunho",aviso:"Bula pendente de aprovação humana."};
}
