/** Mobis permanece informativa, independentemente da configuração genérica de venda.
 * Não autoriza oferta comercial. Outros lojistas conservam a regra anterior.
 */
export function suprimirDadosComerciais(slug:string,fase:string,modo:string):boolean {
 return slug==="mobis" || fase!=="producao" || modo==="catalogo";
}
