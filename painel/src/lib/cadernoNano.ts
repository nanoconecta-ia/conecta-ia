export const LIMITE_RASCUNHO_NANO=1000;
export type ItemCaderno={id:string;sku:string|null;nome:string|null;marca:string|null;taxonomia_no_id:string|null};
export type AnotacoesNano={objetivo:string;evidencias:string};
export function montarRascunhoNano(item:ItemCaderno|null,categoria:string|null,notas:AnotacoesNano){
 const campos=item?["Produto ID: "+item.id,"SKU: "+(item.sku??"a confirmar"),"Produto: "+(item.nome??"a confirmar"),"Marca: "+(item.marca??"a confirmar"),"Taxonomia registrada: "+(categoria??"a confirmar")]:["Produto: ainda não selecionado; não presumir identidade."];
 return ["Enriquecimento técnico — rascunho",...campos,"Objetivo: "+(notas.objetivo.trim()||"Conferir identidade, OEM, aplicação, taxonomia e dados técnicos."),"Anotações e fontes a conferir: "+(notas.evidencias.trim()||"Não informadas."),"Apresente propostas por campo, fonte, valor/unidade e confiança. Indique lacunas. Não aprove, publique ou grave no ERP."].join("\n");
}
export function rascunhoNanoValido(texto:string){return texto.trim().length>0&&texto.length<=LIMITE_RASCUNHO_NANO;}