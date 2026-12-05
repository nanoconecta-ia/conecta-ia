// Tipos canônicos do agente (formato de blocos no estilo Messages API) e erro de IA.
export interface Ferramenta { name: string; description: string; input_schema: Record<string, unknown> }
export type Bloco =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean }
  /** Arquivo anexado pelo usuário (imagem ou PDF) para ESTE turno; texto vira bloco "text" delimitado. `dados` = base64. Nunca é gravado. */
  | { type: "anexo"; nome: string; mime: string; dados: string };
export const temAnexo = (msgs: Mensagem[]): boolean => msgs.some((m) => typeof m.content !== "string" && m.content.some((b) => b.type === "anexo"));
export interface Mensagem { role: "user" | "assistant"; content: string | Bloco[] }

export class IaErro extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

// Política do runtime, independente do corpo da requisição e da flag visual.
// Ausência ou "0" mantém legado; qualquer outro valor bloqueia por segurança.
export function modoMcpOnly(get?: (nome: string) => string | undefined): boolean {
  const runtime = globalThis as { Deno?: { env: { get(nome: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  const valor = get ? get("NANO_MCP_ONLY") : runtime.Deno?.env.get("NANO_MCP_ONLY") ?? runtime.process?.env?.NANO_MCP_ONLY;
  return valor !== undefined && valor !== "0";
}
export function exigirInferenciaPermitida(): void {
  if (modoMcpOnly()) throw new IaErro(403, "MCP_ONLY: inferência interna desativada. Utilize agente MCP autorizado.");
}
