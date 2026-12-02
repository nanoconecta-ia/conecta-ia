// Camada de variantes realistas (raster) dos glifos MA Display.
// Não substitui a autoridade semântica em maIcones.ts — é mapa lateral id→ativo.
// Toda imagem aqui é ILUSTRATIVA, conforme docs/conector-ia/mobis-cadastro-sem-foto-todos-skus-20261119.md
// e a regra de imagens substitutivas: nunca prova fotografia real, OEM, SKU, composição ou compatibilidade.
import injecaoPng from "../assets/ma-display-pilot/raster/injecao.png";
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

export interface AtivoRealistaMA {
  arquivo: string;
  origem: "modelo-imagem-canva" | "fotografia-real" | "fornecedor-autorizado" | "biblioteca-mobis-v3";
  licenca: "uso-interno-mobis-ilustrativo" | "comercial-autorizado";
  natureza: "ilustrativo" | "fotografico-verificado";
  geradoEm: string;
  nota?: string;
  /** Referência documental da autorização comercial explícita, não inferida da origem. */
  aprovacaoComercial?: string;
}

// Mapeia IDs semânticos da biblioteca canônica (maIcones.ts) aos ativos raster.
// Chaves devem bater com `id` em ICONES_MA; valores em estado "candidato" até homologação.
export const REALISTAS_MA: Readonly<Record<string, AtivoRealistaMA>> = {
  "sistema.alimentacao": { arquivo: injecaoPng, origem: "modelo-imagem-canva", licenca: "uso-interno-mobis-ilustrativo", natureza: "ilustrativo", geradoEm: "2026-11-28", nota: "alimentacao-injecao: uso exclusivamente administrativo até homologação comercial" },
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
};

export function realistaMA(id: string | null | undefined): AtivoRealistaMA | undefined {
  if (!id) return undefined;
  return REALISTAS_MA[id];
}

/** Rótulo obrigatório de identificação de imagem ilustrativa. Use em alt/title/legenda. */
export const ROTULO_ILUSTRATIVO = "Imagem ilustrativa — referência visual";

/** Vitrine: falha fechada se licença ou comprovação de aprovação comercial faltar. */
export function realistaMAPublico(id: string | null | undefined): AtivoRealistaMA | undefined {
  const ativo=realistaMA(id);
  return ativo?.licenca==="comercial-autorizado" && ativo.aprovacaoComercial?.trim() ? ativo : undefined;
}
