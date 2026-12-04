// Porta de leitura do Nano.ia sobre o banco. TODA consulta é escopada pela loja AQUI (não depende do chamador lembrar).
// Implementação com cliente estilo supabase-js (service_role no servidor). Os testes rodam esta mesma implementação sobre
// um cliente que fala SQL com um Postgres local, para provar nomes de colunas e filtros contra o esquema real.
import type { Entrada, Ponte } from "./categoria_bling.ts";
import { montarDiagnostico, type LinhaProvedor, type LinhaTurno } from "../diagnostico/estado.ts";
export interface ClienteDados { from(tabela: string): any }

/** Sugestões de categoria APROVADAS pelo lojista, com o que falta para virar proposta de alteração no Bling. Só leitura. */
export interface CategoriasAprovadas {
  /** `aplicado` = o produto já está no nó que a decisão aprovada indica (a sincronização aplicou). */
  entradas: (Entrada & { aplicado: boolean })[];
  pontes: Ponte[];
  /** Ids das categorias que existem no espelho do Bling. */
  categoriasExistentes: string[];
}

export interface PortaDados {
  resumo(): Promise<{ produtos: number; publicados: number; aguardando_aprovacao: number; ativos: number; inativos: number; excluidos: number; ausentes: number; ultima_sincronizacao: string | null }>;
  listarProdutos(o: { apenasNaoPublicados?: boolean; busca?: string; limite?: number }): Promise<unknown[]>;
  verProduto(sku: string): Promise<Record<string, unknown> | { erro: string }>;
  produtoPorSku(sku: string): Promise<{ id: string; bling_id: string; sku: string; nome: string | null; publicado: boolean } | null>;
  itensPendentes(limite?: number, modo?: "campos" | "pesquisa"): Promise<unknown[]>;
  buscarTaxonomia(texto: string): Promise<unknown[]>;
  statusBling(): Promise<unknown>;
  travas(o: { produtoId?: string; sku?: string }): Promise<unknown>;
  propostaEstado(id: string): Promise<unknown>;
  prontoPublicacao(o: { sku: string }): Promise<{ pronto: boolean; faltando: string[] } | { erro: string }>;
  buscarConhecimento(texto: string, tipo?: string, limite?: number): Promise<unknown[]>;
  categoriasAprovadas(): Promise<CategoriasAprovadas>;
  /** Estado da IA da loja (provedores sem segredo) e dos últimos turnos (request_id, status, latência). Só leitura. */
  diagnosticoIa(): Promise<ReturnType<typeof montarDiagnostico>>;
}

const lim = (v: unknown, padrao = 10, max = 20) => Math.min(Math.max(Number.isInteger(v) ? (v as number) : padrao, 1), max);
const seguro = (s: string) => s.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);

export function dadosSupabase(c: ClienteDados, lojaId: string): PortaDados {
  const contar = async (t: string, f?: (b: any) => any) => {
    const b = c.from(t).select("id", { count: "exact", head: true }).eq("loja_id", lojaId);
    return (await (f ? f(b) : b)).count ?? 0;
  };
  const dados: PortaDados = {
    async resumo() {
      const [p, pub, pend, ativos, inativos, excluidos, ausentes, ult] = await Promise.all([
        contar("produtos"), contar("produtos", (b) => b.eq("publicado", true)), contar("produto_enriquecimento", (b) => b.eq("status", "a_confirmar")),
        contar("produtos", (b) => b.eq("situacao", "A")), contar("produtos", (b) => b.eq("situacao", "I")), contar("produtos", (b) => b.eq("situacao", "E")), contar("produtos", (b) => b.eq("situacao", "ausente")),
        c.from("produtos").select("sincronizado_em").eq("loja_id", lojaId).order("sincronizado_em", { ascending: false }).limit(1),
      ]);
      const ultima = (ult as { data?: { sincronizado_em?: string }[] | null }).data?.[0]?.sincronizado_em ?? null;
      return { produtos: p, publicados: pub, aguardando_aprovacao: pend, ativos, inativos, excluidos, ausentes, ultima_sincronizacao: ultima };
    },
    async listarProdutos(o) {
      let q = c.from("produtos").select("nome, sku, preco, estoque, publicado, situacao").eq("loja_id", lojaId).limit(lim(o.limite));
      if (o.apenasNaoPublicados) q = q.eq("publicado", false);
      const b = seguro(o.busca ?? "");
      if (b) q = q.or(`nome.ilike.%${b}%,sku.ilike.%${b}%`);
      return (await q).data ?? [];
    },
    async verProduto(sku) {
      const { data: p } = await c.from("produtos").select("id, nome, sku, preco, estoque, marca, gtin, descricao_curta, peso_kg, situacao, publicado, categoria_bling_id, taxonomia_no_id")
        .eq("loja_id", lojaId).eq("sku", sku).maybeSingle();
      if (!p) return { erro: "Produto não encontrado nesta loja." };
      const { id, ...resto } = p;
      const falta: string[] = [];
      if (!p.sku) falta.push("SKU"); if (!p.preco) falta.push("preço"); if (!p.descricao_curta) falta.push("descrição");
      if (!p.marca) falta.push("marca"); if (!p.gtin) falta.push("GTIN"); if (!p.peso_kg) falta.push("peso");
      const aprovados = (await c.from("produto_enriquecimento").select("id", { count: "exact", head: true }).eq("produto_id", id).eq("status", "aprovado")).count ?? 0;
      return { ...resto, itens_aprovados: aprovados, faltando_para_publicar: falta };
    },
    async produtoPorSku(sku) {
      const { data } = await c.from("produtos").select("id, bling_id, sku, nome, publicado").eq("loja_id", lojaId).eq("sku", sku).maybeSingle();
      return data ?? null;
    },
    async itensPendentes(limite, modo = "campos") {
      if (modo === "pesquisa") {
        // Leitura da fila persistente já existente, não cria nem reivindica tarefas.
        // A paginação é limitada e falha explicitamente; nunca transforma falha em fila vazia.
        type Tarefa = { id:string; produto_id:string; tipo:string; status:string; criado_em:string };
        const grupos = new Map<string,Tarefa[]>();
        const max = lim(limite,10,50);
        // Apply limit after preliminary eligibility, preserving historical diagnostics.
        for (let offset=0; offset<10000; offset+=200) {
          const r=await c.from("enriquecimento_tarefas").select("id, produto_id, tipo, status, criado_em")
            .eq("loja_id",lojaId).eq("status","na_fila").order("criado_em").order("id").range(offset,offset+199);
          if(r.error||!Array.isArray(r.data))throw new Error("Fila de pesquisa indisponivel.");
          for(const t of r.data as Tarefa[]){
            if(grupos.has(t.produto_id))grupos.get(t.produto_id)!.push(t);
            else grupos.set(t.produto_id,[t]);
          }
          if(r.data.length<200)break;
          if(offset===9800)throw new Error("Cobertura da fila de pesquisa insuficiente.");
        }
        if(!grupos.size)return [];
        const ids=[...grupos.keys()];
        const porId=new Map<string,Record<string,unknown>>();
        const bloqueados=new Set<string>();
        for(let offset=0;offset<ids.length;offset+=100){
          const lote=ids.slice(offset,offset+100);
          const [p,pausas]=await Promise.all([
            c.from("produtos").select("id, bling_id, sku, nome, situacao, taxonomia_no_id").eq("loja_id",lojaId).in("id",lote),
            c.from("produto_automacao").select("produto_id").eq("loja_id",lojaId).eq("pausado",true).in("produto_id",lote),
          ]);
          if(p.error||pausas.error||!Array.isArray(p.data)||!Array.isArray(pausas.data))throw new Error("Identidade ou pausas da fila indisponíveis.");
          for(const v of p.data)porId.set(v.id,v);
          for(const v of pausas.data)bloqueados.add(v.produto_id);
        }
        const resultados=ids.map(id=>{
          const produto=porId.get(id);
          if(!produto)throw new Error("Tarefa sem produto identificavel nesta loja.");
          return {produto, tarefas:grupos.get(id), elegivel:produto.situacao==="A"&&typeof produto.sku==="string"&&!!produto.sku.trim()&&!!produto.bling_id&&!bloqueados.has(id),
            pausado:bloqueados.has(id), aviso:"Elegibilidade preliminar; o Porteiro revalida identidade, conflitos e autorizacao na reivindicacao. Nenhuma execucao realizada."};
        });
        return resultados.sort((a,b)=>Number(b.elegivel)-Number(a.elegivel)).slice(0,max);
      }
      // Mantém a resposta legada por campo e acrescenta identidade inequívoca.
      // Não usar relacionamento sem escopo: lê produtos explicitamente da mesma loja.
      const r = await c.from("produto_enriquecimento").select("id, produto_id, campo, valor, fonte, confianca, coletado_em, status, mcp_tarefa_id, mcp_tentativa").eq("loja_id", lojaId).eq("status", "a_confirmar").order("id").limit(lim(limite,10,50));
      if (r.error || !Array.isArray(r.data)) throw new Error("Fila de aprovação indisponível.");
      const ids = [...new Set(r.data.map((v: {produto_id:string}) => v.produto_id))];
      if (!ids.length) return [];
      const p = await c.from("produtos").select("id, bling_id, sku, nome, situacao, taxonomia_no_id").eq("loja_id", lojaId).in("id", ids);
      if (p.error || !Array.isArray(p.data)) throw new Error("Identidades da fila indisponíveis.");
      const porId = new Map<string,Record<string,unknown>>(p.data.map((v: {id:string}) => [v.id, v]));
      return r.data.map((v: {produto_id:string}) => {
        const produto = porId.get(v.produto_id);
        if (!produto) throw new Error("Produto pendente não identificado nesta loja.");
        return { ...v, produto };
      });
    },
    async buscarTaxonomia(texto) {
      const t = seguro(texto);
      if (!t) return [];
      return (await c.from("taxonomia_nos").select("nome, slug, status").ilike("nome", `%${t}%`).limit(15)).data ?? [];
    },
    async diagnosticoIa() {
      // Colunas EXPLÍCITAS: nunca cifrada, final_chave nem base_url.
      const { data: pv } = await c.from("loja_chaves_ia").select("provedor, ativa, modelo, principal, failover, limite_mensal_tokens, tokens_mes, ultimo_uso_em").eq("loja_id", lojaId);
      const { data: tn } = await c.from("mensagens").select("criada_em, metadados").eq("loja_id", lojaId).eq("papel", "assistente").order("criada_em", { ascending: false }).limit(20);
      return montarDiagnostico((pv ?? []) as LinhaProvedor[], (tn ?? []) as LinhaTurno[]);
    },
    async statusBling() {
      return (await c.from("bling_conexoes").select("status, ultimo_sync_ok_em, ultimo_erro").eq("loja_id", lojaId).maybeSingle()).data ?? { status: "pendente" };
    },
    async travas(o) {
      if (!o.produtoId && !o.sku) return { erro: "Informe produto_id ou sku de um produto desta loja." };
      let q = c.from("produtos").select("id, sku, bling_id, situacao").eq("loja_id", lojaId);
      if (o.produtoId) q = q.eq("id", o.produtoId);
      if (o.sku) q = q.eq("sku", o.sku);
      const p = await q.maybeSingle();
      if (p.error) return { erro: "Identidade do produto não confirmada.", elegivel_preliminar: false };
      if (!p.data) return { erro: "Produto não encontrado ou identidade divergente nesta loja.", elegivel_preliminar: false };
      const id = p.data.id;
      const [t, a] = await Promise.all([
        c.from("produto_travas").select("estado, motivo, alterado_em").eq("loja_id", lojaId).eq("produto_id", id).maybeSingle(),
        c.from("produto_automacao").select("pausado").eq("loja_id", lojaId).eq("produto_id", id).maybeSingle(),
      ]);
      if (t.error || a.error) return { erro: "Travas ou pausa indisponíveis; não prossiga.", elegivel_preliminar: false };
      const trava = t.data ?? { estado: "liberado_propostas", motivo: null };
      const bloqueios: string[] = [];
      if (p.data.situacao !== "A") bloqueios.push("produto_nao_ativo");
      if (!p.data.sku?.trim() || p.data.bling_id == null || !String(p.data.bling_id).trim()) bloqueios.push("identidade_incompleta");
      if (a.data?.pausado === true) bloqueios.push("produto_pausado");
      if (trava.estado !== "liberado_propostas") bloqueios.push("trava_operacional");
      return {
        ...trava,
        estado: bloqueios.some(v => v !== "trava_operacional") ? "bloqueado" : trava.estado,
        estado_trava: trava.estado,
        situacao: p.data.situacao,
        pausado: a.data?.pausado === true,
        bloqueios,
        elegivel_preliminar: bloqueios.length === 0,
        aviso: "Consulta preliminar; não concede autorização. A reserva revalida identidade, conflitos, credencial e consentimento da tarefa.",
      };
    },
    async propostaEstado(id) {
      const { data: p } = await c.from("agente_propostas").select("id, titulo, versao, hash, estado, risco, expira_em, agente, provedor, modelo").eq("loja_id", lojaId).eq("id", id).maybeSingle();
      if (!p) return { erro: "Proposta não encontrada nesta loja." };
      const itens = (await c.from("agente_proposta_itens").select("ordem, operacao, alvo, campos, estado, motivo, risco").eq("loja_id", lojaId).eq("proposta_id", id).order("ordem")).data ?? [];
      const ap = (await c.from("agente_aprovacoes").select("decisao, versao, decidido_em, user_id").eq("loja_id", lojaId).eq("proposta_id", id).maybeSingle()).data ?? null;
      return { ...p, itens, aprovacao: ap };
    },
    async prontoPublicacao(o) {
      const { data: p } = await c.from("produtos").select("id, sku, preco, descricao_curta, situacao").eq("loja_id", lojaId).eq("sku", o.sku).maybeSingle();
      if (!p) return { erro: "Produto não encontrado nesta loja." };
      const faltando: string[] = [];
      if (p.situacao !== "A") faltando.push("produto ativo");
      if (!p.sku) faltando.push("sku"); if (p.preco == null) faltando.push("preço");
      if (!p.descricao_curta) {
        const e = (await c.from("produto_enriquecimento").select("id", { count: "exact", head: true }).eq("produto_id", p.id).eq("campo", "descricao_curta").eq("status", "aprovado")).count ?? 0;
        if (!e) faltando.push("descrição curta");
      }
      const img = (await c.from("produto_imagens").select("id", { count: "exact", head: true }).eq("produto_id", p.id).eq("aprovada", true).eq("principal", true).is("removida_em", null)).count ?? 0;
      if (!img) faltando.push("imagem principal aprovada");
      return { pronto: faltando.length === 0, faltando };
    },
    async buscarConhecimento(texto, tipo, limite) {
      const t = seguro(texto);
      if (!t) return [];
      let q = c.from("agente_conhecimento").select("tipo, titulo, conteudo, fonte, fonte_versao, versao, status, coletado_em")
        .or(`loja_id.eq.${lojaId},loja_id.is.null`).textSearch("busca", t, { config: "portuguese", type: "websearch" }).neq("status", "rejeitado").limit(lim(limite, 5, 10));
      if (tipo) q = q.eq("tipo", tipo);
      return (await q).data ?? [];
    },
    async categoriasAprovadas() {
      const [enr, prods, nos, pt, cats] = await Promise.all([
        c.from("produto_enriquecimento").select("produto_id, valor, fonte, confianca").eq("loja_id", lojaId).eq("campo", "categoria_sugerida").eq("status", "aprovado").limit(2000),
        c.from("produtos").select("id, sku, nome, bling_id, situacao, categoria_bling_id, taxonomia_no_id").eq("loja_id", lojaId).limit(5000),
        c.from("taxonomia_nos").select("id, pai_id, nome").limit(5000),
        c.from("bling_categoria_taxonomia").select("bling_categoria_id, taxonomia_no_id").eq("loja_id", lojaId).limit(5000),
        c.from("bling_categorias").select("bling_id, nome").eq("loja_id", lojaId).limit(5000),
      ]);
      const porProduto = new Map<string, any>((prods.data ?? []).map((p: any) => [p.id, p]));
      const noPorId = new Map<string, any>((nos.data ?? []).map((n: any) => [n.id, n]));
      const nomeCat = new Map<string, string>((cats.data ?? []).map((k: any) => [k.bling_id, k.nome]));
      const caminho = (id: string) => { const n = noPorId.get(id); if (!n) return ""; const pai = n.pai_id ? noPorId.get(n.pai_id) : null; return pai ? `${pai.nome} › ${n.nome}` : n.nome; };
      const igual = (a: string, b: string) => a.replace(/\s*[>›]\s*/g, "›").trim() === b.replace(/\s*[>›]\s*/g, "›").trim();
      const entradas = [];
      for (const e of enr.data ?? []) {
        const p = porProduto.get(e.produto_id);
        if (!p || !p.taxonomia_no_id || typeof e.valor !== "string") continue;
        const no = caminho(p.taxonomia_no_id);
        entradas.push({
          produto_id: p.id, sku: p.sku, nome: p.nome, bling_id: p.bling_id, situacao: p.situacao, categoria_atual: p.categoria_bling_id ?? null,
          taxonomia_no_id: p.taxonomia_no_id, no_nome: no, confianca: e.confianca == null ? null : Number(e.confianca), fonte: e.fonte ?? null, aplicado: igual(e.valor, no),
        });
      }
      const pontes = (pt.data ?? []).filter((x: any) => nomeCat.has(x.bling_categoria_id)).map((x: any) => ({ bling_categoria_id: x.bling_categoria_id, nome: nomeCat.get(x.bling_categoria_id)!, taxonomia_no_id: x.taxonomia_no_id }));
      return { entradas, pontes, categoriasExistentes: [...nomeCat.keys()] };
    },
  };
  return dados;
}
