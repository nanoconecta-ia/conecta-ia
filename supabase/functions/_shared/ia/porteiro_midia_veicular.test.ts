import { test } from "node:test";
import { validarMidiaVeicular, type EvidenciaMidiaVeicular } from "./porteiro_midia_veicular.ts";
const hash = "a".repeat(64);
const valida: EvidenciaMidiaVeicular = {
  hash, hashRevisado: hash, identidade: "HR:BR:geracao1", identidadeRevisada: "HR:BR:geracao1",
  fonte: "https://example.com/foto.jpg", direitoConfirmado: true, fotoReal: true,
  fundoBranco: true, veiculoCompleto: true, semMarcaDagua: true,
  semPessoasCenario: true, revisorAutorizado: true,
};
test("evidência completa permite candidatura, não aprovação", () => {
  if (!validarMidiaVeicular(valida).elegivel) throw Error("candidatura recusada");
});
test("foto ausente mantém pendência", () => {
  const r = validarMidiaVeicular(null);
  if (r.elegivel || !r.motivos.includes("foto_pendente")) throw Error("falha aberta");
});
const casos: Array<[Partial<EvidenciaMidiaVeicular>, string]> = [
  [{ fundoBranco: false }, "fundo_branco_nao_confirmado"],
  [{ identidadeRevisada: "outra" }, "geracao_nao_confirmada"],
  [{ hashRevisado: "b".repeat(64) }, "hash_nao_revisado"],
  [{ fonte: "http://example.com" }, "fonte_invalida"],
  [{ direitoConfirmado: false }, "direito_pendente"],
  [{ fotoReal: false }, "foto_real_nao_confirmada"],
  [{ veiculoCompleto: false }, "veiculo_incompleto"],
  [{ semMarcaDagua: false }, "marca_dagua_nao_verificada"],
  [{ semPessoasCenario: false }, "cenario_nao_verificado"],
  [{ revisorAutorizado: false }, "revisao_pendente"],
];
for (const [alteracao, motivo] of casos) {
  test("bloqueia " + motivo, () => {
    const r = validarMidiaVeicular({ ...valida, ...alteracao });
    if (r.elegivel || !r.motivos.includes(motivo)) throw Error("falha aberta: " + motivo);
  });
}
test("evidência vazia não autoriza candidatura", () => {
  if (validarMidiaVeicular({}).elegivel) throw Error("falha aberta");
});
