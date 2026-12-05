// Contrato do Nano MCP First. Não concede autorização: o Porteiro continua decidindo no servidor.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type AlvoNanoMcp = { id: string; sku: string; nome: string | null; situacao: string };
export function alvoUnicoNanoMcp(dados: unknown, sku: string): AlvoNanoMcp {
  if (!Array.isArray(dados) || dados.length !== 1) throw new Error("Identidade não localizada ou ambígua. Confira o espelho.");
  const p = dados[0];
  if (!p || !UUID.test(p.id) || p.situacao !== "A" || p.sku !== sku || !sku.trim() || sku.length > 80)
    throw new Error("Produto inelegível ou identidade divergente.");
  return { id: p.id, sku: p.sku, nome: typeof p.nome === "string" ? p.nome : null, situacao: p.situacao };
}
export function pedidoNanoMcp(loja: string, alvo: AlvoNanoMcp, agente: string, confirmar: boolean) {
  if (!UUID.test(loja) || !UUID.test(alvo.id) || alvo.situacao !== "A" || !alvo.sku.trim() || alvo.sku.length > 80 ||
      !agente.startsWith("oauth:") || !UUID.test(agente.slice(6)) || confirmar !== true)
    throw new Error("Confirme o produto e a autorização OAuth.");
  return { loja_id: loja, acao: "enfileirar_mcp", escopo: "selecionados", produto_ids: [alvo.id], confirmar: true, agente_mcp: agente, limite: 1 };
}
export function tarefaConfirmadaNanoMcp(dados: unknown, produtoId: string): string {
  const d = dados as { ok?: boolean; tarefas?: { produto_id: string; tarefa_id: string }[]; ignoradas?: unknown[] } | null;
  if (!d || d.ok !== true || !Array.isArray(d.tarefas) || !Array.isArray(d.ignoradas) || d.ignoradas.length !== 0 ||
      d.tarefas.length !== 1 || d.tarefas[0]?.produto_id !== produtoId || !UUID.test(d.tarefas[0]?.tarefa_id ?? ""))
    throw new Error("Envio não confirmado ou produto inelegível. Confira a fila antes de repetir.");
  return d.tarefas[0].tarefa_id;
}
