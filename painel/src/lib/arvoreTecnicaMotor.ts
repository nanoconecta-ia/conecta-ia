// Árvore técnica de referência de um motor de combustão — hierarquia ilustrativa
// pai/filho dos componentes. Não substitui o EPC real do fabricante nem carrega
// código OEM: é o esqueleto taxonômico que o Conecta.IA usa para encaixar um SKU
// na categoria correta quando a imagem real ainda não chegou. O código OEM só
// entra quando a aplicação for homologada (com fonte e autorização).
//
// Nomes ilustrativos; o exemplo Tringo D4CB serve como caso de uso, mas nenhum
// código OEM, ano, montadora ou aplicação aparece aqui. A ligação entre este
// esqueleto e um produto real da loja é feita pela taxonomia do banco, não aqui.

export interface NoArvoreTecnica {
  /** Id canônico da biblioteca MA (maIcones.ts) para o glifo ilustrativo. */
  iconeId: string;
  /** Rótulo humano do nó. */
  rotulo: string;
  /** Explicação curta — serve a lojista, não a comprador. */
  nota: string;
  /** Nós filhos (pai/filho). */
  filhos?: readonly NoArvoreTecnica[];
}

export const ARVORE_MOTOR: NoArvoreTecnica = {
  iconeId: "componente.motor-completo",
  rotulo: "Motor completo",
  nota: "Conjunto com cabeçote montado sobre o bloco. SKU de motor completo liga-se neste nó.",
  filhos: [
    {
      iconeId: "componente.motor-parcial",
      rotulo: "Motor parcial",
      nota: "Short block com cabeçote, sem acessórios externos (bomba de água, alternador, coletores externos).",
      filhos: [
        {
          iconeId: "componente.bloco-parcial",
          rotulo: "Bloco parcial (short block)",
          nota: "Bloco com virabrequim, bielas, pistões e mancais — pronto para receber o cabeçote.",
          filhos: [
            { iconeId: "componente.virabrequim", rotulo: "Virabrequim", nota: "Munhões, moentes e contrapesos. SKU próprio; medida de munhão define sobremedida." },
            { iconeId: "componente.biela", rotulo: "Biela", nota: "Conecta o pistão ao virabrequim. Peso e comprimento identificam o conjunto." },
            { iconeId: "componente.pistao", rotulo: "Pistão (com anéis)", nota: "Diâmetro e sobremedida identificam o SKU." },
            { iconeId: "componente.bronzina", rotulo: "Bronzina (biela e mancal)", nota: "Meia-lua de mancal. Dimensionada por sobremedida, sem transferir OEM entre fabricantes sem prova." },
            { iconeId: "componente.jet-cooler", rotulo: "Jet cooler (bico de pulverização)", nota: "Esfria a saia do pistão. Presença varia por versão do motor; não inferir." },
            { iconeId: "componente.junta-cabecote", rotulo: "Junta do cabeçote", nota: "Vedação entre bloco e cabeçote. Espessura define SKU." },
            { iconeId: "componente.parafuso-cabecote", rotulo: "Parafuso de cabeçote", nota: "Parafuso torque angular; não reutilizar em montagem." },
          ],
        },
        {
          iconeId: "componente.cabecote",
          rotulo: "Cabeçote completo",
          nota: "Cabeçote com válvulas, guias, retentores e comando. SKU separado do bloco.",
          filhos: [
            { iconeId: "componente.cabecote-parcial", rotulo: "Cabeçote parcial", nota: "Cabeçote sem válvulas nem comando — base para montagem." },
            { iconeId: "componente.comando", rotulo: "Comando de válvulas", nota: "Eixo de cames. Perfil e cronometragem definem SKU." },
            { iconeId: "componente.valvula-admissao", rotulo: "Válvula de admissão", nota: "Tulipa e haste. Diâmetro de haste e tulipa definem SKU." },
            { iconeId: "componente.valvula-escape", rotulo: "Válvula de escape", nota: "Tulipa de material resistente a calor. Separada da admissão." },
            { iconeId: "componente.guia-valvula", rotulo: "Guia de válvula", nota: "Bucha que guia a haste. Sobremedida pode aparecer em retífica." },
            { iconeId: "componente.retentor-admissao", rotulo: "Retentor de admissão", nota: "Vedação da haste pelo lado da admissão." },
            { iconeId: "componente.retentor-escape", rotulo: "Retentor de escape", nota: "Vedação da haste pelo lado do escape — material diferente da admissão." },
            { iconeId: "componente.coletor-admissao", rotulo: "Coletor de admissão", nota: "Manifold reto, com corredores para cada cilindro." },
            { iconeId: "componente.coletor-escape", rotulo: "Coletor de escape", nota: "Manifold convergente. Em motores turbo, acopla à voluta." },
          ],
        },
      ],
    },
  ],
};

/** Percorre a árvore procurando um nó cujo iconeId bata com o id dado. */
export function noPorIcone(raiz: NoArvoreTecnica, iconeId: string): NoArvoreTecnica | undefined {
  if (raiz.iconeId === iconeId) return raiz;
  for (const f of raiz.filhos ?? []) { const r = noPorIcone(f, iconeId); if (r) return r; }
  return undefined;
}
