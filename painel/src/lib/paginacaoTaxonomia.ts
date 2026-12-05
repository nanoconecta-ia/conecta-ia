// Leitura integral, sem depender do max_rows do PostgREST.
// Cada consulta deve ordenar pelo ID único e informar a contagem exata do mesmo universo.
type Pagina<T> = { data: T[] | null; count: number | null; error: unknown };
export async function lerPaginasTaxonomia<T extends { id: string }>(
  ler: (inicio: number, fim: number) => PromiseLike<Pagina<T>>,
  tamanho = 500,
): Promise<T[]> {
  if (!Number.isInteger(tamanho) || tamanho < 1 || tamanho > 500) throw new Error("Página inválida.");
  const itens: T[] = [];
  const ids = new Set<string>();
  let total: number | null = null;
  for (;;) {
    const p = await ler(itens.length, itens.length + tamanho - 1);
    if (p.error || !Array.isArray(p.data) || p.count === null || !Number.isSafeInteger(p.count) || p.count < 0)
      throw new Error("Não foi possível conferir o total do espelho.");
    if (total === null) total = p.count;
    if (p.count !== total) throw new Error("O espelho mudou durante a consulta. Atualize novamente.");
    if (p.data.length > tamanho || itens.length + p.data.length > total)
      throw new Error("Página incompatível com o total do espelho.");
    for (const item of p.data) {
      if (!item.id || ids.has(item.id)) throw new Error("Identidade repetida na paginação do espelho.");
      ids.add(item.id); itens.push(item);
    }
    if (itens.length === total) return itens;
    if (!p.data.length) throw new Error("Consulta incompleta do espelho.");
  }
}
