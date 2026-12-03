import {TIPOGRAFIAS_MOBIS,tipografiaPublica,type TipografiaMobis} from "./layoutMobis.ts";
import type {Preferencia} from "./tema.ts";

export const MODELOS_CONECTA=[
 {id:"central",nome:"01 — Central Operacional",descricao:"Origem, inteligência, indicadores e decisões",rotas:["/visao-geral","/estudio","/fila","/catalogo-espelho"]},
 {id:"catalogo",nome:"02 — Bancada de Catálogo",descricao:"Espelho, aplicações, taxonomia e enriquecimento",rotas:["/catalogo-espelho","/catalogo-aplicacao","/taxonomia","/ferramentas","/fila"]},
 {id:"porteiro",nome:"03 — Torre do Porteiro",descricao:"Autorizações, revisão, conexões e segurança",rotas:["/aprovacoes","/fila","/conectores","/gateway","/meu-agente","/dispositivos"]},
 {id:"modular",nome:"04 — Workspace Modular",descricao:"Aplicativos e ferramentas do ambiente",rotas:["/estudio","/studio","/catalogo-aplicacao","/taxonomia","/central","/design","/aparencia","/estrutura-loja","/publicacao"]},
] as const;
export type ModeloConecta=typeof MODELOS_CONECTA[number]["id"];
export const TEMAS_CONECTA=[
 {id:"hibrido",nome:"01 — Conecta híbrido",perfil:"hibrido-mobis",tema:"claro"},
 {id:"industrial",nome:"02 — Mobis industrial",perfil:"mobis",tema:"claro"},
 {id:"clean",nome:"03 — Anthropic Clean",perfil:"anthropic",tema:"claro"},
 {id:"premium",nome:"04 — Grafite Premium",perfil:"mobis",tema:"escuro"},
] as const satisfies readonly {id:string;nome:string;perfil:string;tema:Preferencia}[];
export {TIPOGRAFIAS_MOBIS};
export const SISTEMAS_MA_VISUAIS=[
 ["sistema.motor","Motor"],["componente.cabecote","Cabeçote"],["sistema.freios","Freios"],
 ["sistema.suspensao","Suspensão"],["sistema.arrefecimento","Arrefecimento"],["sistema.eletrica","Elétrica"],
 ["sistema.transmissao","Transmissão"],["sistema.filtros","Filtros"],["sistema.lubrificantes","Lubrificantes"],
] as const;
type Armazem=Pick<Storage,"getItem"|"setItem">|null;
export function modeloConecta(v:unknown):ModeloConecta{return MODELOS_CONECTA.find(m=>m.id===v)?.id??"central";}
export function lerAparencia(a:Armazem){
 try{return {modelo:modeloConecta(a?.getItem("conecta:modelo")),tipografia:tipografiaPublica(a?.getItem("conecta:tipografia"))};}
 catch{return {modelo:"central" as ModeloConecta,tipografia:"ma-display" as TipografiaMobis};}
}
export function gravarAparencia(a:Armazem,modelo:ModeloConecta,tipografia:TipografiaMobis){
 try{a?.setItem("conecta:modelo",modeloConecta(modelo));a?.setItem("conecta:tipografia",tipografiaPublica(tipografia));}catch{/* local facultativo */}
}
export function atalhosConecta(modelo:ModeloConecta,menu:readonly [string,string][]){
 const ordem=MODELOS_CONECTA.find(m=>m.id===modelo)!.rotas as readonly string[];
 return ordem.flatMap(r=>menu.filter(m=>m[0]===r).slice(0,1));
}