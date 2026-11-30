// Camada de variantes realistas (raster) dos glifos MA Display.
// Não substitui a autoridade semântica em maIcones.ts — é mapa lateral id→ativo.
// Toda imagem aqui é ILUSTRATIVA, conforme docs/conector-ia/mobis-cadastro-sem-foto-todos-skus-20261119.md
// e a regra de imagens substitutivas: nunca prova fotografia real, OEM, SKU, composição ou compatibilidade.
import motorPng from "../assets/ma-display-pilot/raster/motor.png";
import freiosPng from "../assets/ma-display-pilot/raster/freios.png";
import suspensaoPng from "../assets/ma-display-pilot/raster/suspensao.png";
import arrefecimentoPng from "../assets/ma-display-pilot/raster/arrefecimento.png";
import eletricaPng from "../assets/ma-display-pilot/raster/eletrica.png";
import transmissaoPng from "../assets/ma-display-pilot/raster/transmissao.png";
import filtragemPng from "../assets/ma-display-pilot/raster/filtragem.png";
import lubrificacaoPng from "../assets/ma-display-pilot/raster/lubrificacao.png";
import cabecotePng from "../assets/ma-display-pilot/raster/cabecote.png";
import carroceriaSvg from "../assets/mobis-v3-sistemas/carroceria.svg";
import acessoriosSvg from "../assets/mobis-v3-sistemas/acessorios.svg";

import injecaoPng from "../assets/ma-display-pilot/raster/injecao.png";
import virabrequimPng from "../assets/ma-display-pilot/raster/virabrequim.png";

import sistema_escapamento_maWebp from "../assets/ma-display-pilot/raster/escapamento.webp";
import sistema_iluminacao_maWebp from "../assets/ma-display-pilot/raster/iluminacao.webp";
import sistema_vela_maWebp from "../assets/ma-display-pilot/raster/vela.webp";
import sistema_todas_maWebp from "../assets/ma-display-pilot/raster/todas.webp";
import componente_comando_maWebp from "../assets/ma-display-pilot/raster/comando.webp";
import componente_valvula_admissao_maWebp from "../assets/ma-display-pilot/raster/valvula-admissao.webp";
import componente_valvula_escape_maWebp from "../assets/ma-display-pilot/raster/valvula-escape.webp";
import componente_guia_valvula_maWebp from "../assets/ma-display-pilot/raster/guia-valvula.webp";
import componente_retentor_admissao_maWebp from "../assets/ma-display-pilot/raster/retentor-admissao.webp";
import componente_retentor_escape_maWebp from "../assets/ma-display-pilot/raster/retentor-escape.webp";
import componente_coletor_admissao_maWebp from "../assets/ma-display-pilot/raster/coletor-admissao.webp";
import componente_coletor_escape_maWebp from "../assets/ma-display-pilot/raster/coletor-escape.webp";
import componente_cabecote_parcial_maWebp from "../assets/ma-display-pilot/raster/cabecote-parcial.webp";
import componente_motor_completo_maWebp from "../assets/ma-display-pilot/raster/motor-completo.webp";
import componente_motor_parcial_maWebp from "../assets/ma-display-pilot/raster/motor-parcial.webp";
import componente_bloco_parcial_maWebp from "../assets/ma-display-pilot/raster/bloco-parcial.webp";
import componente_biela_maWebp from "../assets/ma-display-pilot/raster/biela.webp";
import componente_pistao_maWebp from "../assets/ma-display-pilot/raster/pistao.webp";
import componente_bronzina_maWebp from "../assets/ma-display-pilot/raster/bronzina.webp";
import componente_jet_cooler_maWebp from "../assets/ma-display-pilot/raster/jet-cooler.webp";
import componente_junta_cabecote_maWebp from "../assets/ma-display-pilot/raster/junta-cabecote.webp";
import componente_parafuso_cabecote_maWebp from "../assets/ma-display-pilot/raster/parafuso-cabecote.webp";

export interface AtivoRealistaMA {
  arquivo: string;
  origem: "modelo-imagem-canva" | "modelo-imagem-chatgpt" | "fotografia-real" | "fornecedor-autorizado" | "biblioteca-mobis-v3";
  licenca: "uso-interno-mobis-ilustrativo" | "comercial-autorizado";
  natureza: "ilustrativo" | "fotografico-verificado";
  geradoEm: string;
  nota?: string;
}

// Mapeia IDs semânticos da biblioteca canônica (maIcones.ts) aos ativos raster.
// Chaves devem bater com `id` em ICONES_MA; valores em estado "candidato" até homologação.
export const REALISTAS_MA: Readonly<Record<string, AtivoRealistaMA>> = {
  "sistema.motor":          { arquivo: motorPng,          origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28" },
  "sistema.freios":         { arquivo: freiosPng,         origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28" },
  "sistema.suspensao":      { arquivo: suspensaoPng,      origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28" },
  "sistema.arrefecimento":  { arquivo: arrefecimentoPng,  origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28" },
  "sistema.eletrica":       { arquivo: eletricaPng,       origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28" },
  "sistema.transmissao":    { arquivo: transmissaoPng,    origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28" },
  "sistema.filtros":        { arquivo: filtragemPng,      origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28", nota: "render de filtro cobre a família 'filtros' da taxonomia" },
  "sistema.lubrificantes":  { arquivo: lubrificacaoPng,   origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28" },
  "componente.cabecote":    { arquivo: cabecotePng,       origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28", nota: "cabecote é componente do sistema.motor, exibido como atalho visual conforme norma 28/11" },
  "sistema.carroceria":     { arquivo: carroceriaSvg,     origem: "biblioteca-mobis-v3", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "SVG oficial M-STYLE V3 reaproveitado como ativo realista; mantém paleta grafite/vermelho/aço" },
  "sistema.acessorios":     { arquivo: acessoriosSvg,     origem: "biblioteca-mobis-v3", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "SVG oficial M-STYLE V3 reaproveitado como ativo realista; mantém paleta grafite/vermelho/aço" },
  "sistema.alimentacao":    { arquivo: injecaoPng,        origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28", nota: "Ativo preexistente do piloto, representação ilustrativa do sistema de injeção; candidato, não prova aplicação." },
  "componente.virabrequim":  { arquivo: virabrequimPng,    origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28", nota: "Ativo preexistente do piloto; candidato, não representa SKU específico." },
  "sistema.escapamento": { arquivo: sistema_escapamento_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "sistema.iluminacao": { arquivo: sistema_iluminacao_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "sistema.vela": { arquivo: sistema_vela_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "sistema.todas": { arquivo: sistema_todas_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.comando": { arquivo: componente_comando_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.valvula-admissao": { arquivo: componente_valvula_admissao_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.valvula-escape": { arquivo: componente_valvula_escape_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.guia-valvula": { arquivo: componente_guia_valvula_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.retentor-admissao": { arquivo: componente_retentor_admissao_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.retentor-escape": { arquivo: componente_retentor_escape_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.coletor-admissao": { arquivo: componente_coletor_admissao_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.coletor-escape": { arquivo: componente_coletor_escape_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.cabecote-parcial": { arquivo: componente_cabecote_parcial_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.motor-completo": { arquivo: componente_motor_completo_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.motor-parcial": { arquivo: componente_motor_parcial_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.bloco-parcial": { arquivo: componente_bloco_parcial_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.biela": { arquivo: componente_biela_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.pistao": { arquivo: componente_pistao_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.bronzina": { arquivo: componente_bronzina_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.jet-cooler": { arquivo: componente_jet_cooler_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.junta-cabecote": { arquivo: componente_junta_cabecote_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
  "componente.parafuso-cabecote": { arquivo: componente_parafuso_cabecote_maWebp, origem: "modelo-imagem-chatgpt", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-29", nota: "Candidato MA Display — não prova identidade nem aplicação de produto." },
};

export function realistaMA(id: string | null | undefined): AtivoRealistaMA | undefined {
  if (!id) return undefined;
  return REALISTAS_MA[id];
}

/** Rótulo obrigatório de identificação de imagem ilustrativa. Use em alt/title/legenda. */
export const ROTULO_ILUSTRATIVO = "Imagem ilustrativa — referência visual";
