// Validador puro: recebe evidências de revisão confiável do servidor, nunca flags do agente.
// Não concede aprovação nem substitui as travas existentes.
export type EvidenciaMidiaVeicular = {
  hash: string; hashRevisado: string; identidade: string; identidadeRevisada: string;
  fonte: string; direitoConfirmado: boolean; fotoReal: boolean;
  fundoBranco: boolean; veiculoCompleto: boolean; semMarcaDagua: boolean;
  semPessoasCenario: boolean; revisorAutorizado: boolean;
};
export function validarMidiaVeicular(e: Partial<EvidenciaMidiaVeicular> | null) {
  if (!e) return { elegivel: false, motivos: ['foto_pendente'] };
  const motivos: string[] = [];
  if (!/^[a-f0-9]{64}$/i.test(e.hash ?? '') || e.hash !== e.hashRevisado) motivos.push('hash_nao_revisado');
  if (!e.identidade?.trim() || e.identidade !== e.identidadeRevisada) motivos.push('geracao_nao_confirmada');
  try { const u = new URL(e.fonte ?? ''); if (u.protocol !== 'https:' || u.username || u.password) throw Error(); } catch { motivos.push('fonte_invalida'); }
  if (e.direitoConfirmado !== true) motivos.push('direito_pendente');
  if (e.fotoReal !== true) motivos.push('foto_real_nao_confirmada');
  if (e.fundoBranco !== true) motivos.push('fundo_branco_nao_confirmado');
  if (e.veiculoCompleto !== true) motivos.push('veiculo_incompleto');
  if (e.semMarcaDagua !== true) motivos.push('marca_dagua_nao_verificada');
  if (e.semPessoasCenario !== true) motivos.push('cenario_nao_verificado');
  if (e.revisorAutorizado !== true) motivos.push('revisao_pendente');
  return { elegivel: motivos.length === 0, motivos };
}
