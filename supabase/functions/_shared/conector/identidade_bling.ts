// Auditoria somente leitura. Não escolhe mestre, não corrige espelho e não autoriza escrita.
import type { PortaBling } from "./porta_bling.ts";
import type { PortaDados } from "./dados.ts";

type Resumo = { id: string; codigo: string; nome: string; situacao: string; marca: string; gtin: string };
const idValido = (id: string) => /^[1-9]\d{0,19}$/.test(id);
const gtinValido = (s: string) => /^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(s) &&
  (10 - [...s.slice(0, -1)].reverse().reduce((n, x, i) => n + Number(x) * (i % 2 ? 1 : 3), 0) % 10) % 10 === Number(s.slice(-1));
const resumo = (p: any): Resumo => ({ id: String(p?.id ?? ""), codigo: String(p?.codigo ?? ""), nome: String(p?.nome ?? ""), situacao: String(p?.situacao ?? ""), marca: String(p?.marca ?? ""), gtin: String(p?.gtin ?? "").trim() });

export async function auditarIdentidadeBling(bling: PortaBling | undefined, dados: Pick<PortaDados, "produtoPorSku">, sku: string) {
  const falha = (erro: string) => ({ erro, escrita_liberada: false });
  if (!bling) return falha("Leitura do Bling indisponível.");
  if (!sku || sku.length > 80) return falha("SKU inválido.");
  try {
    const candidatos = new Map<string, Resumo>();
    const porSku: Resumo[] = [];
    const ids = new Set<string>();
    for(const [criterio,situacao] of [[2,"A"],[3,"I"],[4,"E"]] as const){
      const r=await bling.ler("bling.produtos.consultar",{sku,criterio});
      const lista=(r.corpo as any)?.data;
      if(r.status!==200||!Array.isArray(lista)||lista.length>=100)return falha("Consulta por SKU inconclusiva ou truncada; conferir paginação.");
      for(const row of lista){
        const p=resumo(row);
        if(p.codigo!==sku||p.situacao!==situacao||!idValido(p.id)||ids.has(p.id))return falha("Listagem de situação inconsistente.");
        ids.add(p.id);porSku.push(p);
      }
    }
    if (!porSku.length) return falha("Nenhum código exato encontrado; não autoriza recadastro.");
    if (porSku.length > 20 || porSku.some(p => !idValido(p.id))) return falha("Conjunto de candidatos inválido ou acima do limite de auditoria.");
    for (const p of porSku) {
      const lido = await bling.ler("bling.produtos.confirmar", { id: p.id });
      const atual = resumo((lido.corpo as any)?.data);
      if (lido.status !== 200 || atual.id !== p.id || atual.codigo !== sku || atual.situacao !== p.situacao) return falha("Identidade ou situação alterada/inconclusiva na leitura por ID.");
      candidatos.set(atual.id, atual);
    }
    const gtins = [...new Set([...candidatos.values()].map(p => p.gtin).filter(Boolean))];
    if (gtins.length > 10) return falha("Muitos GTINs divergentes; auditoria manual necessária.");
    const invalidos = gtins.filter(g => !gtinValido(g));
    for (const gtin of gtins.filter(gtinValido)) {
      const lido = await bling.ler("bling.produtos.consultar_ativos", { gtin });
      const rows = (lido.corpo as any)?.data;
      if (lido.status !== 200 || !Array.isArray(rows) || rows.length >= 100) return falha("Consulta de ativos por GTIN inconclusiva ou truncada.");
      for (const row of rows) {
        const id = String(row?.id ?? "");
        if (!idValido(id)) return falha("ID inválido na busca por GTIN.");
        if (!candidatos.has(id) && candidatos.size >= 20) return falha("Limite de candidatos atingido; auditoria manual necessária.");
        const detalhe = await bling.ler("bling.produtos.confirmar", { id });
        const atual = resumo((detalhe.corpo as any)?.data);
        if (detalhe.status !== 200 || atual.id !== id || atual.situacao !== "A" || atual.gtin !== gtin) return falha("Resultado por GTIN não confirmado na leitura por ID.");
        const anterior = candidatos.get(id);
        if (anterior && (anterior.situacao !== atual.situacao || anterior.codigo !== atual.codigo || anterior.gtin !== atual.gtin)) return falha("Cadastro mudou durante a auditoria.");
        candidatos.set(id, atual);
      }
    }
    const registros = [...candidatos.values()];
    const ativos = registros.filter(p => p.situacao === "A");
    const espelho = await dados.produtoPorSku(sku);
    const espelhoId = espelho ? String(espelho.bling_id ?? "") : null;
    const bloqueios: string[] = [];
    if (ativos.length !== 1) bloqueios.push("Quantidade de candidatos ativos diferente de um.");
    if (!espelhoId || ativos.length !== 1 || espelhoId !== ativos[0].id) bloqueios.push("Espelho ausente ou não corresponde ao único candidato ativo.");
    if (invalidos.length) bloqueios.push("GTIN inválido no histórico.");
    if (gtins.length > 1) bloqueios.push("GTINs diferentes no histórico.");
    if (!gtins.length) bloqueios.push("Nenhum GTIN disponível para cruzamento.");
    if (registros.length > 1) bloqueios.push("Revisar identidade física, estoque e histórico documental antes de qualquer conciliação.");
    return { modo: "auditoria", sku, candidatos: registros, espelho_bling_id: espelhoId, gtins_invalidos: invalidos, bloqueios, escrita_liberada: false, escopo: "SKU exato (consultas separadas de ativos, inativos e excluídos) e GTIN de candidatos (somente ativos); não verifica notas, OEM, fornecedor ou identidade física.", aviso: "Nenhum mestre escolhido, nenhum registro alterado. A aprovação e a conciliação documental são etapas distintas." };
  } catch {
    return falha("Falha de leitura durante a auditoria; nenhuma decisão liberada.");
  }
}

// Projeção restrita para pesquisa MCP; não altera a auditoria original nem libera ERP.
// A função original confirma todos os candidatos por ID e consulta GTIN válido.
export function identidadeAtivaParaPesquisa(r:Awaited<ReturnType<typeof auditarIdentidadeBling>>,blingId:string){
 if(!("candidatos" in r)||!Array.isArray(r.candidatos)||!blingId)return {ok:false,aviso_historico_bling:null};
 const ativos=r.candidatos.filter(p=>p.situacao==="A");
 if(ativos.length!==1||ativos[0].id!==blingId||r.espelho_bling_id!==blingId)return {ok:false,aviso_historico_bling:null};
 const avisos:string[]=[];
 if(r.candidatos.some(p=>p.situacao!=="A"))avisos.push("Há registro histórico inativo/excluído; somente o ID ativo será pesquisado.");
 if(!ativos[0].gtin)avisos.push("GTIN do ativo ausente; nenhuma equivalência é presumida.");
 else if(!gtinValido(ativos[0].gtin))avisos.push("GTIN do ativo inválido; nenhuma equivalência é presumida.");
 return {ok:true,aviso_historico_bling:avisos.join(" ")||null};
}
