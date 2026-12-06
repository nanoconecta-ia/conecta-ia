// SEO da loja (verify_jwt = false; NÃO implantada nesta fase). GET /sitemap.xml, /sitemap-N.xml, /robots.txt, /feed/merchant.xml,
// /produto/<sku> (HTML renderizado no servidor) e /politicas/<slug>. A loja é resolvida NO SERVIDOR: por domínio verificado
// (DNS e SSL, via ?host= ou x-forwarded-host do proxy) ou por ?loja=<slug> (prévia: noindex, sem canonical, sem sitemap/feed).
// O domínio usado nas URLs absolutas é sempre o principal ativo gravado no banco, nunca o que o cliente enviou.
// Só lê produto PUBLICADO de loja ATIVA, imagem publicável (aprovada + direitos) e política APROVADA. Sem custo/fornecedor/bling_id.
import { createClient } from "npm:@supabase/supabase-js@2";
import { normalizarHost, SLUG_RE } from "../_shared/loja/publica.ts";
import { responderSeo } from "../_shared/seo/rotas.ts";
import { dominioSeoAutorizado } from "../_shared/loja/meta_publicacao_informativa.ts";
import { skuDoCaminho } from "../_shared/seo/url.ts";
import { slugAplicacaoValido, projetarAplicacaoLegada, type AplicacaoSeo } from "../_shared/seo/aplicacao.ts";
import type { ImagemPublica, LojaSeo, PoliticasPublicas, ProdutoSeo } from "../_shared/seo/dados.ts";

const PAGINA = 1000, MAX_PRODUTOS = 50_000;
const resposta = (r: { status: number; cabecalhos: Record<string, string>; corpo: string }) => new Response(r.corpo, { status: r.status, headers: r.cabecalhos });

// deno-lint-ignore no-explicit-any
async function todas(consulta: (de: number, ate: number) => PromiseLike<{ data: any[] | null; error: unknown }>, max = MAX_PRODUTOS): Promise<any[]> {
  const out: any[] = [];
  for (let de = 0; de < max; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw new Error("falha ao ler os dados");
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGINA) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Método não permitido.", { status: 405, headers: { allow: "GET, HEAD" } });
  const url = new URL(req.url);
  const caminho = "/" + url.pathname.split("/").slice(url.pathname.split("/").indexOf("loja-seo") + 1).filter(Boolean).join("/");
  const host = normalizarHost(url.searchParams.get("host") ?? req.headers.get("x-forwarded-host") ?? "");
  const slug = url.searchParams.get("loja") ?? "";
  const generico = () => resposta(responderSeo(caminho, null, []));
  if (!host && !SLUG_RE.test(slug)) return generico();

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    let lojaId: string | null = null;
    if (host) { // host informado e não verificado => nada de cair para o slug
      const { data } = await sb.from("dominios_ativos").select("loja_id").eq("dominio", host).maybeSingle();
      lojaId = data?.loja_id ?? null;
      if (!lojaId) return generico();
    }
    const q = sb.from("lojas").select("id, nome, slug, whatsapp, ativa, ambiente");
    const { data: l } = await (lojaId ? q.eq("id", lojaId) : q.eq("slug", slug)).maybeSingle();
    // SEO e feed só disponibilizam conteúdo de lojas oficialmente liberadas.
    if (!l || l.ativa === false || l.ambiente !== "producao") return generico();

    const { data: doms } = await sb.from("dominios_ativos").select("dominio, principal").eq("loja_id", l.id).order("principal", { ascending: false }).limit(1);
    const { data: pol } = await sb.from("loja_politicas").select("razao_social, cnpj, endereco, telefone, email_contato, garantia_legal_dias, arrependimento_dias, garantia_texto, troca_devolucao_texto, entrega_texto, privacidade_texto, termos_texto").eq("loja_id", l.id).eq("status", "aprovada").maybeSingle();
    // META: a privacidade REST ainda não foi homologada. Mobis permanece em prévia SEO.
    // Acesso por slug também é prévia, mesmo quando existe domínio cadastrado.
    const dominioSeo = dominioSeoAutorizado(l.slug,!!host,doms?.[0]?.dominio ?? null);
    const loja: LojaSeo = { nome: l.nome, slug: l.slug, ativa: true, dominio: dominioSeo, whatsapp: l.whatsapp ?? null, politicas: (pol as PoliticasPublicas | null) ?? null };

    if(!loja.dominio && (caminho==="/feed/merchant.xml" || /^\/sitemap(?:-\d+)?\.xml$/.test(caminho))){
      const r=responderSeo(caminho,loja,[]);
      return req.method==="HEAD"?new Response(null,{status:r.status,headers:r.cabecalhos}):resposta(r);
    }
    // Só o necessário: página de produto lê um SKU; sitemap/feed leem todos os publicados.
    const sku = (caminho.match(/^\/produto\/([^/]+)$/) ?? [])[1];
    const skuAlvo = sku ? skuDoCaminho(sku) : null;
    if (sku && !skuAlvo) return resposta(responderSeo(caminho, loja, []));
    const appSlug=caminho.match(/^\/aplicacao\/([^/]+)$/)?.[1];
    if(appSlug&&(!slugAplicacaoValido(appSlug)||l.slug!=="mobis"))return generico();
    const mapa=caminho==="/sitemap.xml"||/^\/sitemap-\d+\.xml$/.test(caminho);
    const appRows=l.slug==="mobis"&&(appSlug||mapa&&loja.dominio)?await todas((de,ate)=>{
      let c=sb.from("produto_aplicacoes").select("produto_id,pagina_slug,pagina_titulo,pagina_descricao,modelo,motorizacao,ano_inicial,ano_final,codigo_oem,restricao,contraindicacao,status,pagina_indexavel,modelo_id,fonte,coletado_em").eq("loja_id",l.id).eq("status","aprovado").eq("pagina_indexavel",true).not("pagina_slug","is",null).order("id").range(de,ate);
      if(appSlug)c=c.eq("pagina_slug",appSlug);
      return c;
    }):[];
    if(appSlug&&appRows.length!==1)return generico();
    const precisaProdutos = caminho === "/sitemap.xml" || /^\/sitemap-\d+\.xml$/.test(caminho) || caminho === "/feed/merchant.xml" || !!skuAlvo || !!appSlug;
    let produtos: ProdutoSeo[] = [];
    let aplicacoes: AplicacaoSeo[]=[];
    if ((precisaProdutos && loja.dominio !== null) || skuAlvo || appSlug) {
      const linhas = await todas((de, ate) => {
        const cols="id, sku, nome, descricao_curta, marca, gtin, publicado, situacao, sincronizado_em, taxonomia_no_id";
        let c = sb.from("produtos").select(l.slug==="mobis"?cols:cols+", preco, estoque").eq("loja_id", l.id).eq("publicado", true).eq("situacao","A").order("sku").order("id").range(de, ate);
        if (skuAlvo) c = c.eq("sku", skuAlvo);
        if(appSlug)c=c.eq("id",appRows[0].produto_id);
        return c;
      });
      if(skuAlvo&&linhas.length!==1)return generico();
      const ids = new Set<string>(linhas.map((p) => p.id));
      const imagens = new Map<string, ImagemPublica[]>();
      for (const i of await todas((de, ate) => sb.from("imagens_publicaveis").select("produto_id, url, principal, ordem, tipo, alt_texto, largura_px, altura_px, fundo_branco").eq("loja_id", l.id).order("ordem").range(de, ate))) {
        if (!ids.has(i.produto_id)) continue;
        (imagens.get(i.produto_id) ?? imagens.set(i.produto_id, []).get(i.produto_id)!).push(i as ImagemPublica);
      }
      const longas = new Map<string, string>(), mpns = new Map<string, string>();
      for (const e of await todas((de, ate) => sb.from("produto_enriquecimento").select("produto_id, valor").eq("loja_id", l.id).eq("campo", "descricao_longa").eq("status", "aprovado").range(de, ate)))
        if (ids.has(e.produto_id) && typeof e.valor === "string") longas.set(e.produto_id, e.valor);
      for (const c of await todas((de, ate) => sb.from("produto_codigos").select("produto_id, valor").eq("loja_id", l.id).eq("tipo", "fabricante").eq("status", "aprovado").order("valor").range(de, ate)))
        if (ids.has(c.produto_id) && !mpns.has(c.produto_id)) mpns.set(c.produto_id, c.valor);
      const nosIds = [...new Set(linhas.map((p) => p.taxonomia_no_id).filter(Boolean))] as string[];
      const { data: nos } = nosIds.length ? await sb.from("taxonomia_nos").select("id, nome").eq("status", "aprovado").in("id", nosIds) : { data: [] as { id: string; nome: string }[] };
      const nomeNo = new Map<string, string>((nos ?? []).map((n: { id: string; nome: string }) => [n.id, n.nome] as [string, string]));
      const skuPorId=new Map(linhas.map(p=>[p.id,p.sku]));
      // Não inferir prova estruturada de texto/status legado. Sem prova, consulta
      // não indexável (e fonte contraditória = 404); não entra no sitemap.
      aplicacoes=appRows.flatMap(a=>{const sku=skuPorId.get(a.produto_id);return typeof sku==="string"?[projetarAplicacaoLegada(a,sku)]:[]});
      produtos = linhas.map((p) => ({
        sku: p.sku, nome: p.nome, descricao: p.descricao_curta, descricao_longa: longas.get(p.id) ?? null, marca: p.marca, gtin: p.gtin, mpn: mpns.get(p.id) ?? null,
        preco: p.preco == null ? null : Number(p.preco), estoque: p.estoque == null ? null : Number(p.estoque), publicado: p.publicado === true, situacao: p.situacao,
        atualizado_em: p.sincronizado_em, categoria: nomeNo.get(p.taxonomia_no_id) ?? null, imagens: imagens.get(p.id) ?? [],
      }));
    }
    // Página de produto: aplicações e ficha técnica APROVADAS (rpc só devolve aprovado). Falha aqui não derruba a página.
    if (skuAlvo && produtos.length === 1 && produtos[0].sku) {
      const alvo = produtos[0];
      const { data: ap } = await sb.rpc("aplicacoes_publicas_do_produto", { p_loja: l.id, p_sku: alvo.sku });
      if (Array.isArray(ap?.aplicacoes)) alvo.aplicacoes = ap.aplicacoes;
      const { data: bu } = await sb.rpc("bula_tecnica_do_sku", { p_loja: l.id, p_sku: alvo.sku });
      const pecas = Array.isArray(bu?.pecas) ? bu.pecas : [];
      alvo.bula = { medidas: pecas.flatMap((x: { medidas: { nome: string; valor: number; unidade: string }[] }) => x.medidas), contraindicacoes: pecas.flatMap((x: { contraindicacoes: { tipo: string; texto: string }[] }) => x.contraindicacoes) };
    }
    // Acesso por slug à página filha é prévia, mesmo se a loja tem domínio.
    const r = responderSeo(caminho, loja, produtos, aplicacoes);
    if(!loja.dominio){r.cabecalhos={...r.cabecalhos,"cache-control":"no-store","x-robots-tag":"noindex, nofollow"};}
    return req.method === "HEAD" ? new Response(null, { status: r.status, headers: r.cabecalhos }) : resposta(r);
  } catch {
    return new Response("Serviço indisponível.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
});
