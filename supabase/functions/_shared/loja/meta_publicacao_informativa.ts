/** Mobis permanece informativa, independentemente da configuração genérica de venda.
 * Não autoriza oferta comercial. Outros lojistas conservam a regra anterior.
 */
export function suprimirDadosComerciais(slug:string,fase:string,modo:string):boolean {
 return slug==="mobis" || fase!=="producao" || modo==="catalogo";
}

/** Enquanto a revisão de privacidade P0 não for homologada, a Mobis não tem autorização SEO nesta PR. O domínio precisa vir do registro verificado, nunca do cliente. */
export function dominioSeoAutorizado(slug:string,acessoPorDominio:boolean,dominioVerificado:string|null):string|null {
 return slug==="mobis" || !acessoPorDominio ? null : dominioVerificado;
}
