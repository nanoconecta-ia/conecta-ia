// Espelho SOMENTE LEITURA do catálogo do Bling (varredura periódica). Nunca escreve no Bling.
// Custo, fornecedor e preço de compra NUNCA são copiados. Lógica pura sobre portas: testável sem Supabase nem rede.
// Caminhos/params da API v3 ainda "conferido: false" (documentação oficial inacessível): conferir antes de confiar em produção.

export interface ItemLista { id: number; nome?: string; codigo?: string; preco?: number; situacao?: string; formato?: string; idProdutoPai?: number; estoque?: { saldoVirtualTotal?: number } }
// deno-lint-ignore no-explicit-any
export type Detalhe = any;

export interface LinhaProduto {
  loja_id: string; bling_id: string; sku: string | null; nome: string | null; preco: number | null; estoque: number | null;
  situacao: string | null; categoria_bling_id: string | null; marca: string | null; gtin: string | null; gtin_tributario: string | null;
  descricao_curta: string | null; descricao_complementar: string | null; peso_kg: number | null; largura_cm: number | null;
  altura_cm: number | null; profundidade_cm: number | null; unidade: string | null; condicao: string | null; formato: string | null;
  pai_bling_id: string | null; volumes: number | null; sincronizado_em: string;
}

const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const pos = (v: unknown): number | null => (typeof v === "number" && v > 0 ? v : null); // 0 = "não informado": nunca vira dado

/** Mapeia o produto do Bling para a linha do espelho. Só campos permitidos; nada de custo/fornecedor. */
export function mapearProduto(lojaId: string, lista: ItemLista, d: Detalhe | null, agoraISO: string): LinhaProduto {
  const x = d ?? {};
  return {
    loja_id: lojaId, bling_id: String(lista.id),
    sku: txt(x.codigo ?? lista.codigo), nome: txt(x.nome ?? lista.nome),
    preco: typeof (x.preco ?? lista.preco) === "number" ? (x.preco ?? lista.preco) : null,
    estoque: typeof (x.estoque?.saldoVirtualTotal ?? lista.estoque?.saldoVirtualTotal) === "number" ? (x.estoque?.saldoVirtualTotal ?? lista.estoque?.saldoVirtualTotal) : null,
    situacao: txt(x.situacao ?? lista.situacao),
    categoria_bling_id: x.categoria?.id ? String(x.categoria.id) : null,
    marca: txt(x.marca), gtin: txt(x.gtin), gtin_tributario: txt(x.gtinEmbalagem),
    descricao_curta: txt(x.descricaoCurta), descricao_complementar: txt(x.descricaoComplementar),
    peso_kg: pos(x.pesoBruto) ?? pos(x.pesoLiquido), largura_cm: pos(x.dimensoes?.largura), altura_cm: pos(x.dimensoes?.altura),
    profundidade_cm: pos(x.dimensoes?.profundidade), unidade: txt(x.unidade), condicao: x.condicao != null ? String(x.condicao) : null,
    formato: txt(x.formato ?? lista.formato), pai_bling_id: lista.idProdutoPai ? String(lista.idProdutoPai) : null,
    volumes: pos(x.volumes), sincronizado_em: agoraISO,
  };
}

/** Preserva campos antigos quando o Bling permite LISTAR um excluído, mas não consultar seu detalhe. */
export interface Existente extends Omit<Partial<LinhaProduto>, "sincronizado_em"> {
  bling_id: string; sku: string | null; nome: string | null; preco: number | null; estoque: number | null;
  situacao: string | null; sincronizado_em: string | null;
}

/** Precisa buscar o detalhe? Novo, mudou algo da lista, ou o último detalhe tem mais de `maxIdadeMs`. */
export function precisaDetalhe(l: ItemLista, e: Existente | undefined, agora: number, maxIdadeMs = 24 * 3600_000): boolean {
  if (!e) return true;
  const num = (v: unknown) => (v == null ? null : Number(v));
  // Campo omitido pelo resumo não é evidência de mudança nem deve invalidar todo detalhe já conferido.
  if (l.nome !== undefined && txt(l.nome) !== txt(e.nome)) return true;
  if (l.codigo !== undefined && txt(l.codigo) !== txt(e.sku)) return true;
  if (l.situacao !== undefined && txt(l.situacao) !== txt(e.situacao)) return true;
  if (l.preco !== undefined && num(l.preco) !== num(e.preco)) return true;
  if (l.estoque?.saldoVirtualTotal !== undefined && num(l.estoque.saldoVirtualTotal) !== num(e.estoque)) return true;
  return !e.sincronizado_em || agora - Date.parse(e.sincronizado_em) > maxIdadeMs;
}

/** Imagem encontrada no cadastro do Bling. Entra no Conecta como candidata PENDENTE, nunca aprovada. */
export interface ImagemBling { bling_id: string; url: string; ordem: number; tipo_bling: "externa" | "interna" }

/** Limite da galeria por produto (invariante do banco, migração 20261102000003). */
export const MAX_IMAGENS_GALERIA = 8;

const urlHttps = (v: unknown): string | null => {
  const t = txt(v);
  if (!t) return null;
  try { const u = new URL(t); return u.protocol === "https:" ? u.toString() : null; } catch { return null; }
};

/** Extrai as URLs https de `midia.imagens` (externas e internas) do detalhe do Bling, sem duplicar, na ordem do cadastro.
 * Só lê; nunca escreve no Bling. Link ilegível ou http é ignorado (não vira dado). */
export function extrairImagensBling(blingId: string, d: Detalhe | null): ImagemBling[] {
  const m = d?.midia?.imagens;
  if (!m) return [];
  const vistas = new Set<string>();
  const out: ImagemBling[] = [];
  const lerLista = (lista: unknown, tipo: "externa" | "interna", campo: string) => {
    if (!Array.isArray(lista)) return;
    for (const it of lista) {
      const url = urlHttps(it?.[campo] ?? it?.link);
      if (!url || vistas.has(url)) continue;
      vistas.add(url);
      out.push({ bling_id: blingId, url, ordem: out.length, tipo_bling: tipo });
    }
  };
  lerLista(m.externas, "externa", "link");
  lerLista(m.internas, "interna", "link");
  return out.slice(0, MAX_IMAGENS_GALERIA);
}

export type GrupoLista = "ativos" | "inativos" | "excluidos";
/** Uma resposta inválida nunca é uma página vazia válida. */
export function interpretarPaginaBling(resposta:unknown):{itens:ItemLista[]}|{erro:string}{
 const d=(resposta as {data?:unknown}|null)?.data;
 if(!Array.isArray(d)||d.some(x=>!x||typeof x!=="object"||!Number.isSafeInteger(x.id)||x.id<=0))return {erro:"Resposta de listagem inválida do Bling"};
 return {itens:d as ItemLista[]};
}
export function interpretarDetalheBling(resposta:unknown,id:number):Detalhe|null{
 const d=(resposta as {data?:unknown}|null)?.data;
 return d&&typeof d==="object"&&!Array.isArray(d)&&(d as {id?:unknown}).id===id?d:null;
}
export interface PortasSync {
  /** `grupo`: produtos ativos, inativos ou excluídos (critério 2, 3 e 4 da API v3). */
  listarPagina(pagina: number, limite: number, grupo?: GrupoLista): Promise<{ itens: ItemLista[] } | { erro: string }>;
  detalhe(id: number): Promise<Detalhe | null>;
  existentes(): Promise<Existente[]>;
  gravar(linhas: LinhaProduto[]): Promise<void>;
  /** Opcional. Registra imagens do Bling como candidatas pendentes (idempotente por URL). Chamada após `gravar`. */
  registrarImagens?(imagens: ImagemBling[]): Promise<number>;
  marcarAusentes(blingIds: string[]): Promise<void>; // só chamado com a listagem COMPLETA
  registrarErro(mensagem: string, detalhe?: Record<string, unknown>): Promise<void>;
  espera(ms: number): Promise<void>;
  agora(): number;
}
export interface ResultadoSync { paginas: number; vistos: number; gravados: number; detalhes: number; resumosExcluidos: number; ausentes: number; completo: boolean; imagensNovas?: number; erro?: string }

const LIMITE = 100, INTERVALO_MS = 350; // ~3 req/s por conta

/** Fallback controlado para excluído sem GET /produtos/{id} (pode devolver 404).
 * Preserva metadados previamente espelhados, atualiza apenas valores conhecidos e força situacao E.
 * Custo, fornecedor e campos fiscais nunca são lidos, mapeados ou guardados.
 */
export function resumirExcluido(lojaId: string, item: ItemLista, anterior: Existente | undefined, agoraISO: string): LinhaProduto {
  const base = mapearProduto(lojaId, { ...item, situacao: "E" }, null, agoraISO);
  return {
    ...base,
    ...anterior,
    loja_id: lojaId,
    bling_id: String(item.id),
    sku: txt(item.codigo) ?? anterior?.sku ?? null,
    nome: txt(item.nome) ?? anterior?.nome ?? null,
    preco: typeof item.preco === "number" ? item.preco : anterior?.preco ?? null,
    estoque: typeof item.estoque?.saldoVirtualTotal === "number" ? item.estoque.saldoVirtualTotal : anterior?.estoque ?? null,
    situacao: "E",
    sincronizado_em: agoraISO,
  };
}

/** Lista todas as situações antes de gravar: SKU identifica conflito ativo, não identidade física.
 * Um histórico confirmado E/I mantém seu próprio ID; nunca transfere cadastro, GTIN ou publicação.
 * A varredura parcial não marca ausentes. A releitura forçada prioriza detalhes após o inventário de IDs. */
export async function sincronizar(lojaId: string, p: PortasSync, orcamentoMs = 100_000, forcarSkus: ReadonlySet<string> = new Set()): Promise<ResultadoSync> {
  const ini = p.agora();
  const r: ResultadoSync = { paginas: 0, vistos: 0, gravados: 0, detalhes: 0, resumosExcluidos: 0, ausentes: 0, completo: false };
  const ex = new Map((await p.existentes()).map((e) => [e.bling_id, e]));
  const normalizar = (s: unknown) => txt(s)?.toUpperCase() ?? null;
  const forcar = new Set([...forcarSkus].map(normalizar));
  const skuDonos = new Map<string, Set<string>>();
  const adicionar = (sku: string | null, id: string) => {
    if (!sku) return;
    const ids = skuDonos.get(sku) ?? new Set<string>();
    ids.add(id); skuDonos.set(sku, ids);
  };
  for (const e of ex.values()) if (e.situacao === "A") adicionar(normalizar(e.sku), e.bling_id);
  const vistos = new Set<string>();
  const inventario: { item: ItemLista; grupo: GrupoLista }[] = [];
  const ativosObservados = new Map<string, Set<string>>();
  let lote: LinhaProduto[] = [];
  let falhasDetalhe = 0;
  let falhasSku = 0;
  let imagensLote: ImagemBling[] = [];
  const expirou = () => p.agora() - ini > orcamentoMs;
  const descarregar = async () => {
    if (lote.length) { await p.gravar(lote); r.gravados += lote.length; lote = []; }
    if (imagensLote.length && p.registrarImagens) {
      const pend = imagensLote; imagensLote = [];
      try { r.imagensNovas = (r.imagensNovas ?? 0) + await p.registrarImagens(pend); }
      catch { await p.registrarErro("falha ao registrar imagens do Bling", { produtos: new Set(pend.map((i) => i.bling_id)).size }); }
    }
  };
  // Não escolher arbitrariamente o primeiro candidato ativo de uma paginação.
  for (const grupo of ["ativos", "inativos", "excluidos"] as GrupoLista[]) {
    for (let pagina = 1; ; pagina++) {
      if (expirou()) { r.erro = "tempo esgotado antes de concluir a varredura"; return r; }
      const pg = await p.listarPagina(pagina, LIMITE, grupo);
      await p.espera(INTERVALO_MS);
      if ("erro" in pg) {
        r.erro = pg.erro; await p.registrarErro(pg.erro, { pagina, grupo }); return r;
      }
      r.paginas++;
      for (const it of pg.itens) {
        if (!Number.isSafeInteger(it.id) || it.id <= 0 || vistos.has(String(it.id))) {
          r.erro = !Number.isSafeInteger(it.id) || it.id <= 0 ? "ID inválido na listagem do Bling" : "ID repetido na listagem do Bling";
          await p.registrarErro(r.erro, { pagina, grupo }); return r;
        }
        const id = String(it.id);
        vistos.add(id); r.vistos++;
        const situacao = grupo === "ativos" ? "A" : grupo === "inativos" ? "I" : "E";
        // Estado explícito contraditório não constitui prova de nenhuma das três situações.
        if (it.situacao && it.situacao !== situacao) {
          r.erro = "situação contraditória na listagem do Bling";
          await p.registrarErro(r.erro, { pagina, grupo, bling_id: id }); return r;
        }
        const item = { ...it, situacao };
        inventario.push({ item, grupo });
        const sku = normalizar(item.codigo);
        if (grupo === "ativos" && sku) {
          const ids = ativosObservados.get(sku) ?? new Set<string>();
          ids.add(id); ativosObservados.set(sku, ids);
        }
      }
      if (pg.itens.length < LIMITE) break;
    }
  }
  const conflitosRegistrados = new Set<string>();
  const conflito = async (sku: string, ids: Set<string>) => {
    falhasSku++;
    const chave = sku + ":" + [...ids].sort().join(",");
    if (conflitosRegistrados.has(chave)) return;
    conflitosRegistrados.add(chave);
    await p.registrarErro("SKU ativo repetido entre IDs do Bling", { sku, bling_ids: [...ids].sort() });
  };
  // Primeiro atualizar situações históricas de IDs antes ativos (com evidência desta rodada).
  // Cada desativação é persistida antes de liberar seu SKU; uma falha não libera o dono.
  const prioridade = (v: typeof inventario[number]) =>
    v.grupo !== "ativos" && ex.get(String(v.item.id))?.situacao === "A" ? 0 :
    normalizar(v.item.codigo) && forcar.has(normalizar(v.item.codigo)) ? 1 :
    v.grupo === "ativos" ? 2 : 3;
  // Retomar por dados já persistidos: dentro de cada prioridade, novos e mais antigos primeiro.
  const idade = (v: typeof inventario[number]) => {
    const t = Date.parse(ex.get(String(v.item.id))?.sincronizado_em ?? "");
    return Number.isFinite(t) ? t : 0;
  };
  inventario.sort((a,b) => prioridade(a) - prioridade(b) || idade(a) - idade(b));
  for (const {item, grupo} of inventario) {
    const id = String(item.id);
    const anterior = ex.get(id);
    const skuLista = normalizar(item.codigo);
    if (grupo === "ativos" && skuLista && (ativosObservados.get(skuLista)?.size ?? 0) > 1) {
      await conflito(skuLista, ativosObservados.get(skuLista)!); continue;
    }
    if (!forcar.has(skuLista) && !precisaDetalhe(item, anterior, p.agora())) continue;
    if (expirou()) { await descarregar(); r.erro = "tempo esgotado durante a leitura dos detalhes"; return r; }
    const d = await p.detalhe(item.id);
    r.detalhes++; await p.espera(INTERVALO_MS);
    let linha: LinhaProduto;
    if (!d) {
      if (grupo !== "excluidos") {
        falhasDetalhe++; await p.registrarErro("detalhe indisponível", { bling_id: item.id, grupo }); continue;
      }
      linha = resumirExcluido(lojaId, item, anterior, new Date(p.agora()).toISOString());
      r.resumosExcluidos++;
    } else {
      // Revalidar o ID e o estado; não despublicar com evidência contraditória.
      if (d.id !== item.id || (d.situacao && d.situacao !== item.situacao)) {
        falhasDetalhe++; await p.registrarErro("identidade ou situação contraditória no detalhe do Bling", { bling_id: item.id, grupo }); continue;
      }
      linha = mapearProduto(lojaId, item, d, new Date(p.agora()).toISOString());
      // Um SKU diferente do inventário ativo pode ocultar outro conflito: não escolher pelo detalhe.
      if (grupo === "ativos" && normalizar(linha.sku) !== skuLista) {
        falhasDetalhe++; await p.registrarErro("SKU divergente entre lista e detalhe do Bling", { bling_id: item.id, grupo }); continue;
      }
    }
    const sku = normalizar(linha.sku);
    if (linha.situacao === "A" && sku) {
      const outros = new Set([...(skuDonos.get(sku) ?? []), ...(ativosObservados.get(sku) ?? [])]);
      outros.delete(id);
      if (outros.size) { outros.add(id); await conflito(sku, outros); continue; }
    }
    lote.push(linha);
    if (p.registrarImagens && d && grupo === "ativos") imagensLote.push(...extrairImagensBling(id, d));
    // A desativação só libera o SKU depois de gravada. Não libera por ausência ou por nome.
    if (anterior?.situacao === "A" && linha.situacao !== "A") {
      await descarregar();
      const antigo = normalizar(anterior.sku);
      if (antigo) skuDonos.get(antigo)?.delete(id);
    }
    if (linha.situacao === "A") adicionar(sku, id);
    if (lote.length >= 50 || forcar.has(skuLista)) await descarregar();
  }
  await descarregar();
  if (falhasDetalhe || falhasSku) {
    r.erro = `varredura parcial: ${falhasDetalhe} detalhes indisponíveis, ${falhasSku} conflitos de SKU`;
    return r; // nenhum registro é marcado "ausente" com pendências
  }
  if (vistos.size === 0 && ex.size > 0) {
    r.erro = "listagem vazia inesperada para loja com produtos";
    await p.registrarErro(r.erro, { existentes: ex.size });
    return r; // proteção contra resposta vazia falsa da API
  }
  // Só após as 3 situações terem sido totalmente verificadas.
  const ausentes = [...ex.keys()].filter((id) => !vistos.has(id) && ex.get(id)!.situacao !== "ausente");
  if (ausentes.length) {
    await p.marcarAusentes(ausentes);
    r.ausentes = ausentes.length;
  }
  r.completo = true;
  return r;
}
