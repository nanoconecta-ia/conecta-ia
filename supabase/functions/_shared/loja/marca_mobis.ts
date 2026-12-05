// Projeção comercial exclusivamente Mobis. Decisão explícita do lojista em 05/12/2026.
// Não altera cadastro físico, vínculos OEM, outras lojas ou registros sem marca.
// Reconciliar com o cadastro canônico de aliases do PR 554 na homologação conjunta.
export const TRIM_GO_MOBIS = "Trim-Go Autoparts";
const aliases = new Set(["marca: trim go","trim go","trim go autoparts","trim-go","trim-go autoparts","trimgo","trimgo autoparts","trimigo","trimigo autoparts"]);
export function marcaPublicaMobis(marca: string | null): string | null {
  return marca !== null && aliases.has(marca.trim().toLowerCase()) ? TRIM_GO_MOBIS : marca;
}
export function facetasMarcaMobis(brutas: string[]): string[] {
  return [...new Set(brutas.map(m=>marcaPublicaMobis(m)!))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
}
export function marcasBrutasDaSelecao(brutas: string[], solicitada: unknown): string[] {
  if(typeof solicitada!=="string" || solicitada.length>120) return [];
  const canonica=marcaPublicaMobis(solicitada);
  return brutas.filter(m=>marcaPublicaMobis(m)===canonica);
}
