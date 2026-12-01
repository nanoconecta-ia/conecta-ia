// Projeção pura do pacote cadastral aprovado: sem rede, RPC, persistência ou autorização de escrita.
// Chamar SOMENTE com fatos públicos recuperados de registros homologados no servidor (nunca o JSON bruto do agente).
// Não substitui a verificação de fontes, identidade canônica, permissões e aprovação da versão exata.
export type TipoFato = "produto" | "marca" | "oem" | "fabricante" | "ean" | "aplicacao" | "especificacao" | "composicao" | "restricao";
export type FatoPublico = { tipo: TipoFato; texto: string; evidencia_id: string };
export type TextoERP = { nome: string; descricao_curta: string; descricao_complementar: string };
const rotulos: Record<TipoFato, string> = { produto:"Produto", marca:"Marca", oem:"Referência OEM", fabricante:"Código do fabricante", ean:"GTIN/EAN", aplicacao:"Aplicação homologada", especificacao:"Especificação", composicao:"Composição", restricao:"Restrição" };
const esc = (s: string) => s.replace(/[&<>"']/g, x => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[x]!));
const textoValido = (s: unknown, max: number): s is string => typeof s === "string" && s.trim().length > 0 && s.length <= max && !/[\u0000-\u001f\u007f<>]/.test(s);
const idValido = (s: string) => /^[1-9]\d{0,19}$/.test(s);
const normalizar = (s: unknown) => typeof s === "string" ? s.trim() : null;

export function projetarTextoCadastro(blingId: string, fatos: readonly FatoPublico[]) {
  if (!idValido(blingId) || !Array.isArray(fatos) || fatos.length > 60) throw new Error("Identidade ou conjunto de fatos inválido.");
  for (const f of fatos) {
    if (!f || !Object.prototype.hasOwnProperty.call(rotulos,f.tipo) || !textoValido(f.texto,300) || !textoValido(f.evidencia_id,100)) throw new Error("Fato público inválido ou sem evidência.");
  }
  const valores = (tipo: TipoFato) => [...new Set(fatos.filter(f => f.tipo === tipo).map(f => f.texto.trim()))];
  const produto = valores("produto"), marca = valores("marca");
  if (produto.length !== 1 || marca.length !== 1) throw new Error("Produto e marca devem ter identidade inequívoca.");
  const nome = produto[0] + " — " + marca[0];
  if (nome.length > 120) throw new Error("Título excede 120 caracteres; revisar sem perder a identidade.");
  const resumo = nome + (valores("composicao").length ? ". " + valores("composicao").join("; ") : ".");
  if (resumo.length > 500) throw new Error("Descrição curta excede o limite do pacote.");
  const linhas = (Object.keys(rotulos) as TipoFato[]).flatMap(tipo => valores(tipo).map(v => rotulos[tipo] + ": " + v));
  const descricao = linhas.map(l => "<p>" + esc(l) + "</p>").join("\n");
  if (descricao.length > 12000) throw new Error("Descrição técnica excede o limite do pacote.");
  const campos_bling: TextoERP = { nome, descricao_curta: "<p>" + esc(resumo) + "</p>", descricao_complementar: descricao };
  const palavras_chave = [...new Set(["produto","marca","oem","fabricante","ean","aplicacao"].flatMap(t => valores(t as TipoFato)))];
  return {
    bling_id: blingId, campos_bling,
    seo_conecta: { titulo: nome, descricao: resumo.length <= 160 ? resumo : nome, palavras_chave },
    evidencia_ids: [...new Set(fatos.map(f => f.evidencia_id))],
    pendencias: (["oem","fabricante","ean","aplicacao","especificacao","composicao","restricao"] as TipoFato[]).filter(t => !valores(t).length),
    escrita_liberada: false as const,
  };
}

/** Compara somente os três campos públicos da proposta com GET real do ERP e espelho da MESMA loja/ID.
 * Divergência em HTML também bloqueia: normalização além de trim exige contrato verificado do ERP.
 * Não retorna valores privados nem substitui a conferência dos demais campos pelo executor. */
export function conferirTextoEspelhado(lojaId: string, blingId: string, esperado: TextoERP, erp: Record<string, unknown>, espelho: Record<string, unknown>) {
  if (!lojaId || !idValido(blingId) || String(erp.id ?? "") !== blingId || erp.situacao !== "A" ||
      espelho.loja_id !== lojaId || String(espelho.bling_id ?? "") !== blingId || espelho.situacao !== "A") {
    return { sincronizado: false, divergencias: ["identidade_ou_situacao"], publicacao_liberada: false };
  }
  const mapa = { nome: "nome", descricao_curta: "descricaoCurta", descricao_complementar: "descricaoComplementar" } as const;
  const divergencias: string[] = [];
  for (const k of Object.keys(mapa) as (keyof TextoERP)[]) {
    const valor = normalizar(esperado[k]);
    if (!valor) { divergencias.push("proposta:" + k); continue; }
    if (normalizar(erp[mapa[k]]) !== valor) divergencias.push("bling:" + k);
    if (normalizar(espelho[k]) !== valor) divergencias.push("conecta:" + k);
  }
  return { sincronizado: divergencias.length === 0, divergencias, publicacao_liberada: false };
}
