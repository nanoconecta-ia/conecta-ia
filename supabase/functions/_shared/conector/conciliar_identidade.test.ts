import assert from "node:assert/strict";
import { test } from "node:test";
import { conciliarIdentidadeEspelho, type ResultadoConciliacao } from "./conciliar_identidade.ts";

// Mock RPC que simula o comportamento do Supabase
function mockRpc(respostas: Record<string, ResultadoConciliacao>) {
  return async (nome: string, args: Record<string, unknown>) => {
    assert.equal(nome, "conciliar_identidade_espelho");
    const sku = args.p_sku as string;
    const resp = respostas[sku];
    if (!resp) return { data: null, error: { message: "RPC não encontrada para SKU " + sku } };
    return { data: resp, error: null };
  };
}

// Fixture CI000966: bomba de óleo D4BH — espelho com ID excluído → ativo
const LOJA = "00000000-0000-0000-0000-000000000001";
const SKU_CI000966 = "CI000966";
const BLING_EXCLUIDO = "16721691535";
const BLING_ATIVO = "16745831787";
const PRODUTO_UUID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const AUDIT_UUID = "11111111-2222-3333-4444-555555555555";

test("CI000966: conciliação bem-sucedida de ID excluído para ativo", async () => {
  const rpc = mockRpc({
    [SKU_CI000966]: {
      ok: true,
      produto_id: PRODUTO_UUID,
      sku: SKU_CI000966,
      bling_id_anterior: BLING_EXCLUIDO,
      bling_id_novo: BLING_ATIVO,
      situacao_anterior: "ausente",
      auditoria_id: AUDIT_UUID,
      despausado: true,
    },
  });

  const r = await conciliarIdentidadeEspelho(rpc, {
    loja_id: LOJA,
    sku: SKU_CI000966,
    novo_bling_id: BLING_ATIVO,
    motivo: "Conciliação CI000966: Bling excluiu ID 16721691535 e recriou como 16745831787. Confirmado pela NF e estoque.",
    evidencia: { nf: "NF-e 12345", estoque_verificado: true, candidatos_auditados: 3 },
    aprovador_id: "dono-loja-uuid",
    despausar: true,
  });

  assert.equal(r.ok, true);
  assert.equal(r.produto_id, PRODUTO_UUID);
  assert.equal(r.bling_id_anterior, BLING_EXCLUIDO);
  assert.equal(r.bling_id_novo, BLING_ATIVO);
  assert.equal(r.situacao_anterior, "ausente");
  assert.equal(r.auditoria_id, AUDIT_UUID);
  assert.equal(r.despausado, true);
});

test("rejeita parâmetros inválidos antes de chamar RPC", async () => {
  const rpc = async () => { throw new Error("não deveria chamar RPC"); };

  const sem_sku = await conciliarIdentidadeEspelho(rpc, {
    loja_id: LOJA, sku: "", novo_bling_id: BLING_ATIVO, motivo: "motivo com mais de dez caracteres",
  });
  assert.equal(sem_sku.ok, false);
  assert.equal(sem_sku.erro, "parametros_invalidos");

  const id_invalido = await conciliarIdentidadeEspelho(rpc, {
    loja_id: LOJA, sku: SKU_CI000966, novo_bling_id: "abc", motivo: "motivo com mais de dez caracteres",
  });
  assert.equal(id_invalido.ok, false);
  assert.equal(id_invalido.erro, "bling_id_invalido");

  const motivo_curto = await conciliarIdentidadeEspelho(rpc, {
    loja_id: LOJA, sku: SKU_CI000966, novo_bling_id: BLING_ATIVO, motivo: "curto",
  });
  assert.equal(motivo_curto.ok, false);
  assert.equal(motivo_curto.erro, "motivo_insuficiente");
});

test("produto já conciliado retorna erro sem falha", async () => {
  const rpc = mockRpc({
    [SKU_CI000966]: {
      ok: false,
      erro: "ja_conciliado",
      detalhe: "O espelho já aponta para o bling_id informado",
    },
  });

  const r = await conciliarIdentidadeEspelho(rpc, {
    loja_id: LOJA, sku: SKU_CI000966, novo_bling_id: BLING_ATIVO,
    motivo: "tentativa de reconciliação duplicada neste teste",
  });
  assert.equal(r.ok, false);
  assert.equal(r.erro, "ja_conciliado");
});

test("conflito de bling_id em outro produto retorna erro", async () => {
  const rpc = mockRpc({
    [SKU_CI000966]: {
      ok: false,
      erro: "bling_id_em_uso",
      detalhe: "O bling_id 16745831787 já está atribuído ao produto CI000999",
      produto_conflitante: "ffff0000-0000-0000-0000-000000000001",
    },
  });

  const r = await conciliarIdentidadeEspelho(rpc, {
    loja_id: LOJA, sku: SKU_CI000966, novo_bling_id: BLING_ATIVO,
    motivo: "tentativa de reconciliação com bling_id duplicado",
  });
  assert.equal(r.ok, false);
  assert.equal(r.erro, "bling_id_em_uso");
  assert.ok(r.produto_conflitante);
});

test("erro de RPC é tratado sem exceção", async () => {
  const rpc = async () => ({ data: null, error: { message: "connection refused" } });

  const r = await conciliarIdentidadeEspelho(rpc, {
    loja_id: LOJA, sku: SKU_CI000966, novo_bling_id: BLING_ATIVO,
    motivo: "teste de falha de conexão com o banco",
  });
  assert.equal(r.ok, false);
  assert.equal(r.erro, "rpc_falhou");
  assert.match(r.detalhe!, /connection refused/);
});
