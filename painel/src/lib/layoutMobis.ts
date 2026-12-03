/** Contrato público auditável: nenhum dado fiscal, financeiro ou do fornecedor. */
export const BLOCOS_COMERCIAIS = ["banner","montadoras","taxonomia","catalogo","empresa"] as const;
export type BlocoComercial = typeof BLOCOS_COMERCIAIS[number];
export const PADRAO_LAYOUT = {
  blocos: [...BLOCOS_COMERCIAIS],
  intervalo_segundos: 6,
} as const;

/**
 * Quatro apresentações reais da MESMA loja. O seletor reutiliza a ordem de
 * blocos versionada/aprovada pelo lojista: não cria tabela, token nem mecanismo
 * de publicação paralelo. Sem ponteiro publicado, a Mobis usa o modelo Técnico.
 *
 * A identificação de modelo por ordem é deliberadamente limitada aos quatro
 * arranjos oficiais; ordens manuais continuam válidas e usam o estilo técnico.
 */
export const MODELOS_VISUAIS_MOBIS = [
  { id:"oficial", numero:"01", nome:"Marketplace Comercial", descricao:"Filtros laterais, marcas e catálogo comercial",
    blocos:["banner","taxonomia","montadoras","catalogo","empresa"] },
  { id:"tecnico", numero:"02", nome:"Showroom Premium", descricao:"Banner, sistemas 3D, montadoras e fabricantes",
    blocos:["banner","montadoras","taxonomia","catalogo","empresa"] },
  { id:"impacto", numero:"03", nome:"Catálogo Técnico", descricao:"Navegação por veículo, sistema e componentes",
    blocos:["banner","catalogo","montadoras","taxonomia","empresa"] },
  { id:"hmi", numero:"04", nome:"Híbrido Moderno", descricao:"Departamentos e catálogo com ficha integrada",
    blocos:["banner","taxonomia","catalogo","montadoras","empresa"] },
] as const satisfies readonly {id:string;numero:string;nome:string;descricao:string;blocos:readonly BlocoComercial[]}[];
export type ModeloVisualMobis = (typeof MODELOS_VISUAIS_MOBIS)[number]["id"];
export function modeloVisualDaOrdem(valor:unknown):ModeloVisualMobis {
  const ordem = ordemPublica(valor);
  return MODELOS_VISUAIS_MOBIS.find(m=>m.blocos.join("|")===ordem.join("|"))?.id??"tecnico";
}

export const NOMES_BLOCOS: Record<BlocoComercial,string> = {
  banner:"Carrossel Flash / banner",
  montadoras:"Montadoras e veículos",
  taxonomia:"Sistemas e taxonomia",
  catalogo:"Busca e produtos",
  empresa:"Sobre a Mobis",
};
/** Somente os cinco blocos conhecidos podem entrar na loja. Nomes/strings não viram HTML. */
export function ordemPublica(valor:unknown):BlocoComercial[] {
  if (!Array.isArray(valor) || valor.length!==BLOCOS_COMERCIAIS.length) return [...BLOCOS_COMERCIAIS];
  const whitelist=new Set<string>(BLOCOS_COMERCIAIS);
  if (valor.some(x=>typeof x!=="string"||!whitelist.has(x))) return [...BLOCOS_COMERCIAIS];
  if (new Set(valor).size!==BLOCOS_COMERCIAIS.length) return [...BLOCOS_COMERCIAIS];
  return valor as BlocoComercial[];
}
export function intervaloPublico(valor:unknown):number{
  return Number.isInteger(valor)&&Number(valor)>=4&&Number(valor)<=15?Number(valor):6;
}
export function moverBloco(ordem:readonly BlocoComercial[],de:number,para:number):BlocoComercial[]{
  const copia=[...ordem];
  if(!Number.isInteger(de)||!Number.isInteger(para)||de<0||para<0||de>=copia.length||para>=copia.length)return copia;
  const [movido]=copia.splice(de,1);copia.splice(para,0,movido);return copia;
}

/** Preserva IDs e ponteiros das versões existentes. */
export function showroomDaOrdem(valor:unknown):boolean{
  return ordemPublica(valor).join("|")===PADRAO_LAYOUT.blocos.join("|");
}
export function ordemExibicaoMobis(valor:unknown):BlocoComercial[]{
  return showroomDaOrdem(valor)?["banner","taxonomia","montadoras","catalogo","empresa"]:ordemPublica(valor);
}

export const TIPOGRAFIAS_MOBIS=[
  {id:"ma-display",nome:"MA Display — referência",fonte:'"Eurostile Next Heavy","Arial Black","Inter Variable",Inter,Arial,sans-serif'},
  {id:"moderna",nome:"Moderna — Inter",fonte:'"Inter Variable",Inter,Arial,sans-serif'},
  {id:"classica",nome:"Clássica — Source Serif 4",fonte:'"Source Serif 4",Georgia,serif'},
] as const;
export type TipografiaMobis=typeof TIPOGRAFIAS_MOBIS[number]["id"];
export function tipografiaPublica(v:unknown):TipografiaMobis{
  return TIPOGRAFIAS_MOBIS.find(t=>t.id===v)?.id??"ma-display";
}