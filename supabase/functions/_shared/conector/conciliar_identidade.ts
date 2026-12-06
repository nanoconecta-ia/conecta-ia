// Conciliação de identidade ERP: substitui o bling_id do espelho quando o Bling
// exclui um produto e recria com novo ID. Requer aprovação humana — nunca automático.
// Referência: CI000966 (bomba de óleo D4BH), auditoria em identidade_bling.ts.

export interface ParamsConciliacao {
  loja_id: string;
  sku: string;
  novo_bling_id: string;
  motivo: string;
  evidencia?: Record<string, unknown>;
  aprovador_id?: string;
  despausar?: boolean;
}

export interface ResultadoConciliacao {
  ok: boolean;
  erro?: string;
  detalhe?: string;
  produto_id?: string;
  sku?: string;
  bling_id_anterior?: string;
  bling_id_novo?: string;
  situacao_anterior?: string;
  auditoria_id?: string;
  despausado?: boolean;
  produto_conflitante?: string;
}

export async function conciliarIdentidadeEspelho(
  rpc: (nome: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>,
  params: ParamsConciliacao,
): Promise<ResultadoConciliacao> {
  if (!params.loja_id || !params.sku || !params.novo_bling_id) {
    return { ok: false, erro: "parametros_invalidos", detalhe: "loja_id, sku e novo_bling_id são obrigatórios" };
  }
  if (!/^[1-9]\d{0,19}$/.test(params.novo_bling_id)) {
    return { ok: false, erro: "bling_id_invalido", detalhe: "novo_bling_id deve ser numérico positivo" };
  }
  if (!params.motivo || params.motivo.length < 10) {
    return { ok: false, erro: "motivo_insuficiente", detalhe: "motivo deve ter ao menos 10 caracteres" };
  }

  const { data, error } = await rpc("conciliar_identidade_espelho", {
    p_loja_id: params.loja_id,
    p_sku: params.sku,
    p_novo_bling_id: params.novo_bling_id,
    p_motivo: params.motivo,
    p_evidencia: params.evidencia ?? null,
    p_aprovador_id: params.aprovador_id ?? null,
    p_despausar: params.despausar ?? false,
  });

  if (error) {
    const msg = typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: string }).message)
      : "Falha na RPC de conciliação";
    return { ok: false, erro: "rpc_falhou", detalhe: msg };
  }

  const r = data as ResultadoConciliacao | null;
  if (!r || typeof r !== "object") {
    return { ok: false, erro: "resposta_invalida", detalhe: "RPC retornou dados inesperados" };
  }
  return r;
}
