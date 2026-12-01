// Contrato de pré-validação da futura escrita cadastral Mobis. Puro, sem RPC/rede/escrita.
// A política absoluta mobis_politica.ts continua vigente. Este resultado NÃO é autorização.
// Os dados de revisão e identidade devem vir do servidor, não de flags fornecidas por agentes.
import { verificarGtin } from "../pacote_cadastro/contrato.ts";

export const CAMPOS_CADASTRAIS_PILOTO = ["nome","marca","gtin","descricao_curta","descricao_complementar","peso_kg","largura_cm","altura_cm","profundidade_cm","categoria_bling_id"] as const;
type Campo = typeof CAMPOS_CADASTRAIS_PILOTO[number];
type Registro = { bling_id: string; sku: string; situacao: "A"|"I"|"E"; gtin: string|null; estoque: number|null };
type Identidade = { loja_id: string; sku: string; bling_id: string; produto_id: string; candidatos: readonly Registro[]; espelho_bling_id: string; espelho_produto_id: string; espelho_situacao: string };
type Revisao = { loja_id: string; bling_id: string; produto_id: string; proposta_id: string; versao: number; hash: string; aprovador_id: string; evidencia_ids: readonly string[]; campos: Record<string,unknown> };
type Proposta = { loja_id: string; bling_id: string; produto_id: string; proposta_id: string; versao: number; hash: string; operacao: string; campos: readonly string[]; depois: Record<string,unknown> };
const id = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,19}$/.test(v);
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const texto = (v: unknown,max:number) => typeof v === "string" && v.trim().length>0 && v.length<=max;
const permitido = new Set<string>(CAMPOS_CADASTRAIS_PILOTO);
const formato = (k: string,v: unknown) => {
  if(k==="gtin") return typeof v==="string" && verificarGtin(v);
  if(k==="categoria_bling_id") return id(v);
  if(["peso_kg","largura_cm","altura_cm","profundidade_cm"].includes(k)) return typeof v==="number" && Number.isFinite(v) && v>0;
  return texto(v,k==="nome"?120:k==="marca"?100:k==="descricao_curta"?2000:12000);
};

/** Pré-condições necessárias, mas NÃO suficientes, para integração futura ao executor.
 * Validação documental de identidade, evidências, papel do aprovador, hash, vigência, liberação e
 * leitura atual por ID devem ser feitas pelo backend. Não aceita resolver colisões pelo simples SKU.
 */
export function avaliarCadastroControlado(identidade: Identidade, revisao: Revisao, proposta: Proposta) {
  const bloqueios: string[] = [];
  const negar = (msg:string) => bloqueios.push(msg);
  const i=identidade,r=revisao,p=proposta;
  if(!i||!r||!p) return { elegivel_para_revisao:false, escrita_liberada:false as const, bloqueios:["Contexto incompleto"] };
  if(!uuid(i.loja_id)||!uuid(i.produto_id)||!id(i.bling_id)||!texto(i.sku,80)||
     i.espelho_bling_id!==i.bling_id||i.espelho_produto_id!==i.produto_id||i.espelho_situacao!=="A") negar("Identidade do espelho não reconciliada.");
  if(!Array.isArray(i.candidatos)||i.candidatos.length===0||i.candidatos.length>20) negar("Auditoria de candidatos incompleta.");
  else {
    const registros=i.candidatos;
    if(registros.some(x=>!id(x.bling_id)||!["A","I","E"].includes(x.situacao))||new Set(registros.map(x=>x.bling_id)).size!==registros.length) negar("Auditoria contém registro inválido ou repetido.");
    const ativos=registros.filter(x=>x.situacao==="A");
    if(ativos.length!==1||ativos[0].bling_id!==i.bling_id||ativos[0].sku!==i.sku) negar("Conflito de identidade ativa.");
    if(registros.some(x=>x.bling_id!==i.bling_id&&(typeof x.estoque!=="number"||!Number.isFinite(x.estoque)||x.estoque!==0))) negar("Saldo histórico divergente ou desconhecido: revisão fiscal/estoque segregada.");
    if(registros.some(x=>x.gtin!==null&&(!texto(x.gtin,14)||!verificarGtin(x.gtin)))) negar("GTIN histórico inválido.");
    const gtins=new Set(registros.map(x=>x.gtin).filter(Boolean));
    if(gtins.size>1) negar("GTINs históricos conflitantes.");
  }
  if(p.operacao!=="bling.produtos.alterar") negar("Operação não permitida no piloto cadastral.");
  if(!uuid(p.proposta_id)||!Number.isInteger(p.versao)||p.versao<1||!(/^[a-f0-9]{64}$/i.test(p.hash))||
    r.proposta_id!==p.proposta_id||r.versao!==p.versao||r.hash!==p.hash||!uuid(r.aprovador_id)) negar("Versão ou revisão não corresponde à proposta.");
  if([p,r].some(x=>x.loja_id!==i.loja_id||x.bling_id!==i.bling_id||x.produto_id!==i.produto_id)) negar("Revisão/proposta não correspondem à identidade.");
  if(!Array.isArray(r.evidencia_ids)||new Set(r.evidencia_ids.filter(x=>texto(x,100))).size<2) negar("Evidência documental insuficiente.");
  if(!p.depois||typeof p.depois!=="object"||Array.isArray(p.depois)||!r.campos||typeof r.campos!=="object"||Array.isArray(r.campos)||!Array.isArray(p.campos)) negar("Campos inválidos.");
  else {
    const ks=Object.keys(p.depois).sort();
    if(!ks.length||JSON.stringify(ks)!==JSON.stringify([...p.campos].sort())||JSON.stringify(ks)!==JSON.stringify(Object.keys(r.campos).sort())) negar("Lista de campos não coincide com aprovação.");
    for(const k of ks) {
      if(!permitido.has(k)||!formato(k,p.depois[k])) negar("Campo não permitido ou inválido: "+k);
      if(p.depois[k]!==r.campos[k]) negar("Valor não corresponde à revisão: "+k);
    }
    if(typeof p.depois.gtin==="string"&&Array.isArray(i.candidatos)&&i.candidatos.some(x=>x.gtin&&x.gtin!==p.depois.gtin)) negar("GTIN proposto diverge da identidade auditada.");
  }
  return { elegivel_para_revisao:bloqueios.length===0, escrita_liberada:false as const, bloqueios };
}
