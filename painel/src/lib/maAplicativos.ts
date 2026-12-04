// Identidade de apresentação: jamais concede acesso ou cria rotas.
// Reutiliza apenas glifos semânticos da biblioteca MA existente.
import {iconeMA} from "./maIcones.ts";
export const ICONES_APLICATIVOS_MA: Readonly<Record<string,string>>={
 "/":"modulo.inicio",
 "/visao-geral":"raiz.analytics",
 "/estudio":"modulo.nano",
 "/assistente":"modulo.robo",
 "/nanogpt":"modulo.robo",
 "/conector":"modulo.nano",
 "/conectores":"modulo.nano",
 "/meu-agente":"modulo.nano",
 "/gateway":"modulo.web",
 "/integracoes":"modulo.ajustes",
 "/dispositivos":"modulo.contexto",
 "/central":"modulo.matriz",
 "/indicadores":"raiz.analytics",
 "/catalogo":"modulo.catalogo",
 "/catalogo-aplicacao":"raiz.engineering",
 "/catalogo-espelho":"raiz.erp",
 "/ferramentas":"raiz.engineering",
 "/studio":"raiz.visual",
 "/fila":"modulo.revisao",
 "/aprovacoes":"raiz.auditor",
 "/taxonomia":"raiz.taxonomy",
 "/aparencia":"modulo.ajustes",
 "/estrutura-loja":"modulo.matriz",
 "/publicacao":"raiz.vitrine",
 "/condicoes":"raiz.commercial",
 "/imagens":"raiz.visual",
 "/videos":"modulo.imagens",
 "/design":"modulo.matriz",
 "/bling":"raiz.erp",
 "/contador":"modulo.grafico",
 "/backup":"modulo.historico",
 "/banners":"raiz.visual",
};
export function iconeAplicativoMA(rota:string):string|null{
 const id=Object.hasOwn(ICONES_APLICATIVOS_MA,rota)?ICONES_APLICATIVOS_MA[rota]:null;
 const ic=id?iconeMA(id):undefined;
 return ic&&ic.estado!=="revogado"?ic.id:null;
}