/** Política Mobis: por padrão, Bling somente leitura. Exceção piloto exclusivamente
 * para atualização cadastral aprovada, via sessão humana e executor existente.
 * A chave de ativação é configurada no servidor; nunca em corpo enviado por MCP/LLM.
 * Esta função não substitui aprovação versionada, pré-validação, liberação da loja e porta real. */
import { CAMPOS_CADASTRAIS_PILOTO } from "./cadastro_controlado.ts";
export const MOBIS_LOJA_ID = "cd9d7570-f095-44f2-be28-b9b9cba6578e" as const;
const camposCadastro = new Set<string>(CAMPOS_CADASTRAIS_PILOTO);
export type ExcecaoCadastroMobis = { habilitadaNoServidor: true; item: { operacao:string; alvo:string|null; produto_id:string|null; campos:readonly string[]; depois:Record<string,unknown> } };
export function blingEscritaNegadaPorPolitica(lojaId: string, operacao: string, excecao?: ExcecaoCadastroMobis): boolean {
  if(lojaId.toLowerCase()!==MOBIS_LOJA_ID || !operacao.startsWith("bling.")) return false;
  if(!excecao||excecao.habilitadaNoServidor!==true||operacao!=="bling.produtos.alterar") return true;
  const i=excecao.item;
  if(!i||i.operacao!==operacao||!i.produto_id||!i.alvo||!/^\d{1,20}$/.test(i.alvo)||!Array.isArray(i.campos)||!i.depois||typeof i.depois!=="object"||Array.isArray(i.depois))return true;
  const ks=Object.keys(i.depois).sort();
  return !ks.length||JSON.stringify(ks)!==JSON.stringify([...i.campos].sort())||ks.some(k=>!camposCadastro.has(k));
}
export const MENSAGEM_MOBIS_BLING_SOMENTE_LEITURA =
  "Mobis Autopeças: Bling somente leitura fora da exceção de cadastro controlado por proposta homologada.";
