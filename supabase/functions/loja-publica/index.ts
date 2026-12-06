// Vitrine pública da loja (verify_jwt = false). POST { slug } ou { host } (domínio do cliente) e opcionais { q, pagina }.
// A loja é resolvida NO SERVIDOR: por domínio verificado (DNS e SSL) ou pelo slug. Loja desconhecida/inativa => 404 genérico.
// Devolve produtos publicados; somente no piloto Mobis em teste admite prévia explicitamente marcada, sem preço nem venda.
import { createClient } from "npm:@supabase/supabase-js@2";
import { FONTES, PERFIS, variaveisCss, type Fonte } from "../_shared/loja/tema.ts";
import { modoCliente } from "../_shared/loja/publicacao.ts";
import { suprimirDadosComerciais } from "../_shared/loja/meta_publicacao_informativa.ts";
import { urlProduto } from "../_shared/seo/url.ts";
import { podeConsultarAplicacao, projetarAplicacaoLegada } from "../_shared/seo/aplicacao.ts";
import { cabecalhoIpConfigurado, guardarPublico, portaViaRpc, segredoDoLimite } from "../_shared/limite/publico.ts";
import { aplicacaoCombinaMobis, textoSimples, montarBanners, montarVitrine, normalizarHost, veiculosDaFicha, opcoesVeiculo, produtosDoTipo, produtosDoVeiculo, SLUG_RE, TIPOS_VEICULO, tiposDoVeiculo, type Aplicacao } from "../_shared/loja/publica.ts";

import { facetasMarcaMobis, marcaPublicaMobis, marcasBrutasDaSelecao } from "../_shared/loja/marca_mobis.ts";
import { montarCascata } from "../_shared/loja/cascata.ts";
import { especificacoesPublicas, type EspecificacaoPublica } from "../_shared/loja/publica.ts";
import { perfisPublicos, type PerfilVisual } from "../_shared/loja/meta_perfil_visual.ts";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const POR_PAGINA = 24;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  // limite de requisições ANTES de qualquer consulta pesada: IP (rajada e sustentado) + teto por loja; corpo pequeno
  const g = await guardarPublico({
    endpoint: "loja-publica", req, segredo: segredoDoLimite(Deno.env), cabecalhoIp: cabecalhoIpConfigurado(Deno.env.get("LIMITE_CABECALHO_IP")),
    lojaDe: (b) => normalizarHost(b?.host) ?? (typeof b?.slug === "string" && SLUG_RE.test(b.slug) ? b.slug : null),
    porta: portaViaRpc(sb),
    aoFalhar: (m) => console.warn("limite-publico", m),
    modo: Deno.env.get("LIMITE_MODO") === "bloquear" ? "bloquear" : "observar",
    aoObservar: (camada, negaria) => { if (negaria) console.info("limite-publico", JSON.stringify({ endpoint: "loja-publica", camada, decisao: "negaria" })); },
  });
  if (!g.ok) return new Response(JSON.stringify(g.corpo), { status: g.status, headers: { ...CORS, "Content-Type": "application/json", ...g.cabecalhos } });
  const c = g.corpo;
  const host = normalizarHost(c?.host);
  const slug = typeof c?.slug === "string" && SLUG_RE.test(c.slug) ? c.slug : null;
  if (!host && !slug) return json({ erro: "Loja não encontrada." }, 404);
  const urlDoProduto = (sku: string) => urlProduto(host, sku); // só com domínio informado pelo servidor; sem domínio, sem link
  let lojaId: string | null = null;
  if (host) {
    const { data: d } = await sb.from("dominios_ativos").select("loja_id").eq("dominio", host).maybeSingle();
    lojaId = d?.loja_id ?? null;
  }
  const q = sb.from("lojas").select("id, nome, slug, modo_venda, whatsapp, ativa, ambiente");
  const { data: loja } = await (lojaId ? q.eq("id", lojaId) : host ? q.eq("id", "00000000-0000-0000-0000-000000000000") : q.eq("slug", slug!)).maybeSingle();
  if (!loja || loja.ativa === false) return json({ erro: "Loja não encontrada." }, 404);
  // A vitrine via domínio ativo exige liberação; no modo teste a prévia é acessível apenas pelo slug.
  if (host && loja.ambiente !== "producao") return json({ erro: "Loja ainda em preparação." }, 404);
  const fase = loja.ambiente === "producao" ? "producao" : "teste";
  const faseCliente = modoCliente(fase, loja.modo_venda);
  // Regra mestra: catálogo informativo NÃO mostra preço nem estoque do Bling.
  // Preço do Bling não é preço autorizado para exibição pública.
  const suprimirPreco = suprimirDadosComerciais(loja.slug, fase, faseCliente.modo_venda);
  // Prévia controlada: somente Mobis no link de teste por slug (nunca por domínio)
  // e somente SKUs selecionados pelo lojista com exibicao_teste=true.
  // A prévia não é indexável, não anuncia preço/estoque nem homologa aplicações.


  // Página filha comercial por veículo: a aplicação aponta para o MESMO produto
  // físico do Bling. Só status aprovado E visibilidade explícita são públicos.
  const slugAplicacao = typeof c?.aplicacao_slug === "string" && /^[a-z0-9-]{4,110}$/.test(c.aplicacao_slug) ? c.aplicacao_slug : null;
  if (slugAplicacao && loja.slug === "mobis") {
    const { data: app } = await sb.from("produto_aplicacoes")
      .select("produto_id,modelo,motorizacao,ano_inicial,ano_final,status,pagina_slug,pagina_titulo,pagina_descricao,pagina_indexavel,codigo_oem,restricao,contraindicacao,modelo_id,fonte,coletado_em")
      .eq("loja_id", loja.id).eq("pagina_slug", slugAplicacao).maybeSingle();
    if (!app || app.status !== "aprovado" || app.pagina_indexavel !== true)
      return json({ erro: "Aplicação indisponível." }, 404);
    const { data: p } = await sb.from("produtos")
      .select("id,sku,nome,marca,publicado,situacao,exibicao_teste,taxonomia_no_id")
      .eq("loja_id", loja.id).eq("id", app.produto_id).maybeSingle();
    if (!p?.publicado) return json({ erro: "Produto indisponível." }, 404);
    if (p.situacao !== "A" || !p.sku?.trim()) return json({ erro: "Produto indisponível." }, 404);
    const consulta = projetarAplicacaoLegada(app, p.sku);
    if (!podeConsultarAplicacao(consulta, [p])) return json({ erro: "Aplicação indisponível." }, 404);
    // Só imagens com direitos confirmados são herdadas pelo filho. Fotos
    // candidatas da internet e recortes de fornecedores nunca saem desta view.
    const { data: imgs } = await sb.from("imagens_publicaveis")
      .select("url,principal,ordem").eq("loja_id", loja.id).eq("produto_id", p.id)
      .order("principal", { ascending: false }).order("ordem").limit(8);
    const { data: no } = p.taxonomia_no_id ? await sb.from("taxonomia_nos")
      .select("nome").eq("id", p.taxonomia_no_id).maybeSingle() : { data: null };
    const tel = String(loja.whatsapp ?? "").replace(/\D/g, "");
    const whatsapp = /^55\d{10,11}$/.test(tel)
      ? "https://wa.me/" + tel + "?text=" + encodeURIComponent(
        "Olá, preciso confirmar a aplicação em " + app.modelo + " (" + (app.motorizacao ?? "motor não informado") +
        "), peça Mobis SKU " + p.sku + ". Podem conferir pelo chassi e informar disponibilidade?")
      : null;
    return json({
      loja: { nome: loja.nome, slug: loja.slug, ambiente: fase },
      pagina_aplicacao: {
        slug: app.pagina_slug, titulo: app.pagina_titulo, descricao: app.pagina_descricao,
        modelo: app.modelo, motorizacao: app.motorizacao,
        ano_inicial: app.ano_inicial, ano_final: app.ano_final,
        // Checkpoint 100: pagina_indexavel legado autoriza somente a consulta.
        // A rota SEO exige prova estruturada vigente (aplicacaoIndexavel); este
        // adaptador ainda não recebe essa prova, logo não pode declarar indexável.
        // Não alterar status, SKU, visibilidade da ficha ou aprovação existente.
        status: app.status, indexavel: false,
        sku_pai: p.sku, marca: loja.slug === "mobis" ? marcaPublicaMobis(p.marca ?? null) : p.marca, categoria: no?.nome ?? null,
        codigo_oem: textoSimples(app.codigo_oem, 160), restricao: textoSimples(app.restricao, 500), contraindicacao: textoSimples(app.contraindicacao, 500),
        fotos: (imgs ?? []).map((i: { url: string }) => i.url),
        preco: null, estoque: null, whatsapp,
      },
    });
  }

  const pagina = Math.max(1, Math.min(Number.isInteger(c?.pagina) ? c.pagina : 1, 1000));
  const limpar = (v: unknown, n = 60) => (typeof v === "string" ? v.replace(/[%,()*\\]/g, " ").trim().slice(0, n) : "");
  const busca = limpar(c?.q);
  // O modo "código" limita a busca ao SKU real e a referências APROVADAS.
  // O texto de busca nunca é interpretado como SQL, filtro ou id arbitrário.
  const referenciaExata = loja.slug === "mobis" && c?.referencia_exata === true;
  const buscaOr = busca.replace(/[.:"']/g, " ");
  const modelo = limpar(c?.modelo), motor = limpar(c?.motor), categoria = typeof c?.categoria === "string" && SLUG_RE.test(c.categoria) ? c.categoria : "";
  const tipo = typeof c?.tipo === "string" && Object.hasOwn(TIPOS_VEICULO, c.tipo) ? c.tipo : "";
  const ano = Number.isInteger(c?.ano) && c.ano >= 1950 && c.ano <= 2100 ? (c.ano as number) : undefined;

  // Publicados (id + categoria) e as aplicações APROVADAS deles: alimentam as opções de busca e os filtros.
  const consultaPublicados = sb.from("produtos").select("id, sku, taxonomia_no_id")
    .eq("loja_id", loja.id).eq("publicado", true).eq("situacao", "A");
  const { data: pub } = await consultaPublicados.limit(5000);
  const idsPublicados = (pub ?? []).map((p: { id: string }) => p.id);
  const modoPreviaCatalogo = loja.slug === "mobis" && fase === "teste" && !host && idsPublicados.length === 0;
  let apls: Aplicacao[] = [];
  if (idsPublicados.length) {
    let { data, error: eApl } = await sb.from("produto_aplicacoes").select("produto_id, modelo, motorizacao, ano_inicial, ano_final, modelos(categoria)").eq("loja_id", loja.id).eq("status", "aprovado").limit(5000);
    // antes da migração do tipo de veículo o embed não existe: cai para a leitura simples (sem tipos) em vez de derrubar a busca por veículo
    if (eApl) ({ data } = await sb.from("produto_aplicacoes").select("produto_id, modelo, motorizacao, ano_inicial, ano_final").eq("loja_id", loja.id).eq("status", "aprovado").limit(5000));
    const publicados = new Set(idsPublicados); // filtra em memória: lista grande de ids estoura o tamanho da URL
    apls = ((data ?? []) as unknown as (Aplicacao & { modelos: { categoria: string } | null })[]).filter((a) => publicados.has(a.produto_id)).map(({ modelos: m, ...a }) => ({ ...a, categoria: m?.categoria ?? null }));
  }
  const nosIds = [...new Set((pub ?? []).map((p: { taxonomia_no_id: string | null }) => p.taxonomia_no_id).filter(Boolean))] as string[];
  const { data: nos } = nosIds.length ? await sb.from("taxonomia_nos").select("id, nome, slug").in("id", nosIds) : { data: [] as { id: string; nome: string; slug: string }[] };
  const categorias = (nos ?? []).map((n: { id: string; nome: string; slug: string }) => ({ nome: n.nome, slug: n.slug, total: (pub ?? []).filter((p: { taxonomia_no_id: string | null }) => p.taxonomia_no_id === n.id).length }));

  // A árvore comercial contém somente ancestrais homologados dos produtos já públicos.
  const {data: nosCascata} = loja.slug === "mobis" && nosIds.length ? await sb.from("taxonomia_nos")
    .select("id,pai_id,nome,slug,status").eq("perfil_ramo","autopecas").eq("status","aprovado").limit(1000) : {data:[]};
  const categorias_cascata = loja.slug === "mobis" ? montarCascata(nosCascata ?? [], pub ?? []) : undefined;

  // filtros calculados do dado aprovado (categorias com ícone, montadoras, fabricantes); falha aqui não derruba a vitrine
  const { data: filtros } = await sb.rpc("filtros_da_vitrine", { p_loja: loja.id });

  // Faceta baseada em marca comercial do cadastro público, não equivalência OEM.
  const {data: marcasBrutas} = loja.slug === "mobis" ? await sb.rpc("marcas_publicas_da_loja",{p_loja:loja.id}) : {data:[]};
  const marcasValidas: string[] = Array.isArray(marcasBrutas)?marcasBrutas.filter((m:unknown):m is string=>typeof m==="string"&&m.length>0&&m.length<=120):[];
  const marcas_publicas = loja.slug === "mobis" ? facetasMarcaMobis(marcasValidas) : marcasValidas;
  const marcaSolicitada = loja.slug === "mobis" && c?.marca !== undefined && c.marca !== "";
  const marcasFiltro = marcaSolicitada ? marcasBrutasDaSelecao(marcasValidas,c.marca) : [];
  if(marcaSolicitada && !marcasFiltro.length)
    return json({erro:"Marca não disponível no catálogo público."},400);

  const colunasCatalogo = "id, nome, sku, marca, descricao_curta, sincronizado_em, publicado, exibicao_teste, taxonomia_no_id";
  let consulta = sb.from("produtos").select(suprimirPreco ? colunasCatalogo : colunasCatalogo + ", preco, estoque", { count: "exact" })
    .eq("loja_id", loja.id);
  consulta = modoPreviaCatalogo
    ? consulta.eq("exibicao_teste", true).eq("situacao", "A")
    : consulta.eq("publicado", true).eq("situacao", "A");
  if(marcaSolicitada) consulta=consulta.in("marca",marcasFiltro);
  consulta = consulta.order("nome").order("id").range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  // Espelho de códigos: apenas vínculos realmente aprovados podem levar a um
  // produto; candidato ou pendente não serve como atalho de correspondência.
  let idsPorReferencia: string[] = [];
  if (busca && loja.slug === "mobis") {
    const { data: codigos, error: erroCodigo } = await sb.from("produto_codigos")
      .select("produto_id").eq("loja_id", loja.id).eq("status", "aprovado")
      .in("tipo", ["oem", "fabricante", "sku", "ean", "similar", "substituto", "antigo"])
      .ilike("valor", busca).limit(100);
    if (erroCodigo) console.warn("loja-publica codigo-aprovado indisponivel", erroCodigo.code);
    const publicados = new Set(idsPublicados);
    const refsDiretas = (codigos ?? []) as { produto_id: string; valor?: string }[];
    let refsVerificadas = refsDiretas;
    // Normalização APENAS de separadores de código (ex.: 54410-4B000 = 544104B000).
    // Nunca usar correspondência aproximada nem códigos pendentes. Para lotes maiores,
    // migrar para índice canônico em vez de expandir consulta indiscriminadamente.
    if (!erroCodigo && refsDiretas.length === 0 && busca.length >= 5 &&
      /^[a-z0-9.\/\s-]+$/i.test(busca) && /\d/.test(busca)) {
      const canonico = (v: string) => v.normalize("NFKC").replace(/[^a-z0-9]/gi, "").toUpperCase();
      const chave = canonico(busca);
      const { data: candidatas, error: erroNormalizacao } = await sb.from("produto_codigos")
        .select("produto_id,valor").eq("loja_id", loja.id).eq("status", "aprovado")
        .in("tipo", ["oem", "fabricante", "sku", "ean", "similar", "substituto", "antigo"])
        .limit(1000);
      if (erroNormalizacao) console.warn("loja-publica codigo-normalizado indisponivel", erroNormalizacao.code);
      if (!erroNormalizacao && (candidatas?.length ?? 0) < 1000) {
        refsVerificadas = (candidatas ?? []).filter((r: { valor: string }) => canonico(r.valor) === chave);
      } else if ((candidatas?.length ?? 0) >= 1000) {
        console.warn("loja-publica limite de normalizacao atingido; falha fechada");
      }
    }
    idsPorReferencia = [...new Set(refsVerificadas
      .map((c: { produto_id: string }) => c.produto_id)
      .filter((id: string) => publicados.has(id) && /^[a-f0-9-]{36}$/i.test(id)))];
  }
  if (busca) {
    const trechoIds = idsPorReferencia.length ? `,id.in.(${idsPorReferencia.join(",")})` : "";
    consulta = referenciaExata
      ? consulta.or(`sku.ilike.${buscaOr}${trechoIds}`)
      : consulta.or(`nome.ilike.%${buscaOr}%,sku.ilike.%${buscaOr}%${trechoIds}`);
  }
  if (loja.slug === "mobis" && (modelo || motor || ano !== undefined || tipo)) {
    const ids = [...new Set(apls.filter(a=>aplicacaoCombinaMobis(a,{modelo,motor,ano,tipo})).map(a=>a.produto_id))];
    consulta = consulta.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  } else if (modelo || motor || ano !== undefined) {
    const ids = [...produtosDoVeiculo(apls, { modelo, motor, ano })];
    consulta = consulta.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  if (tipo && loja.slug !== "mobis") {
    const ids = [...produtosDoTipo(apls, tipo)];
    consulta = consulta.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  if (categoria) {
    const no = (nos ?? []).find((n: { slug: string }) => n.slug === categoria);
    consulta = consulta.eq("taxonomia_no_id", no?.id ?? "00000000-0000-0000-0000-000000000000");
  }
  const { data: linhas, count } = await consulta;

  // Ficha do produto (página do produto): pedido com { sku } devolve as aplicações aprovadas daquele produto publicado
  const skuFicha = typeof c?.sku === "string" && c.sku.length <= 80 && !/[\u0000-\u001F\u007F]/.test(c.sku) ? c.sku : "";
  let ficha: { veiculos: ReturnType<typeof veiculosDaFicha>; fotos?:string[]; especificacoes?:EspecificacaoPublica[]; perfis_visuais?:PerfilVisual[] } | null = null;
  if (skuFicha) {
    let consultaFicha = sb.from("produtos").select("id").eq("loja_id", loja.id).eq("sku", skuFicha);
    consultaFicha = consultaFicha.eq("publicado", true).eq("situacao", "A");
    const { data: alvo } = await consultaFicha.maybeSingle();
    if (alvo) {
      ficha = { veiculos: veiculosDaFicha(apls, alvo.id as string) };
      if (loja.slug === "mobis") {
        // Mesmo portão de fotos da página filha, somente o SKU público exato.
        const { data: fotos } = await sb.from("imagens_publicaveis").select("url,principal,ordem")
          .eq("loja_id", loja.id).eq("produto_id", alvo.id)
          .order("principal", { ascending: false }).order("ordem").limit(8);
        ficha.fotos = (fotos ?? []).map((i: {url:string}) => i.url);
        const {data: medidas,error: erroMedidas} = await sb.from("produto_enriquecimento")
          .select("campo,valor,status,fonte,coletado_em").eq("loja_id", loja.id).eq("produto_id", alvo.id)
          .eq("status","aprovado").order("campo").limit(100);
        ficha.especificacoes = erroMedidas ? [] : especificacoesPublicas(medidas ?? []);
        // Somente a ficha elegível exata. Não habilitar perfis em prévia ou retorno ambíguo.
        const exatos=(linhas ?? []).filter((p:{id:string;sku:string|null})=>p.sku===skuFicha);
        if(!modoPreviaCatalogo && exatos.length===1 && exatos[0].id===alvo.id){
          const {data: perfis,error: erroPerfis}=await sb.rpc("meta_perfis_ficha",{p_loja:loja.id,p_produto:alvo.id});
          ficha.perfis_visuais=erroPerfis?[]:perfisPublicos(perfis);
        }
      }
    }
  }

  // imagem principal aprovada de cada produto da página
  const skus = (linhas ?? []).map((l: { sku: string | null }) => l.sku).filter(Boolean) as string[];
  const imagens = new Map<string, string>();
  const codigosAprovadosPorSku = new Map<string, { tipo: string; valor: string }[]>();
  if (skus.length) {
    // Usar a identidade da própria linha elegível. Reconsultar por SKU misturava
    // referências de produtos históricos/excluídos com o registro publicado.
    const ids = (linhas ?? []) as {id:string;sku:string|null;publicado:boolean}[];
    const porId = new Map(ids.filter(p=>p.sku && ids.filter(q=>q.sku===p.sku).length===1).map(p=>[p.id,p.sku!]));
    if (loja.slug === "mobis" && !modoPreviaCatalogo && porId.size) {
      const { data: referencias, error: errRef } = await sb.from("produto_codigos")
        .select("produto_id,tipo,valor").eq("loja_id", loja.id).eq("status", "aprovado")
        .in("produto_id", [...porId.keys()]).limit(200);
      if (errRef) console.warn("loja-publica referencias-aprovadas indisponiveis", errRef.code);
      for (const ref of referencias ?? []) {
        const sku = porId.get(ref.produto_id);
        if (!sku) continue;
        const atual = codigosAprovadosPorSku.get(sku) ?? [];
        if (atual.length < 12) atual.push({ tipo: ref.tipo, valor: ref.valor });
        codigosAprovadosPorSku.set(sku, atual);
      }
    }
    // view da migração 20261019000005: só imagem aprovada, sem retirada e com direitos de uso confirmados (nunca url_original)
    const { data: imgs } = await sb.from("imagens_publicaveis").select("produto_id, url, principal, ordem").eq("loja_id", loja.id).in("produto_id", [...porId.keys()]).order("principal", { ascending: false }).order("ordem");
    for (const i of imgs ?? []) { const s = porId.get(i.produto_id); if (s && !imagens.has(s)) imagens.set(s, i.url); }
  }
  const categoriaPorNo = new Map((nos ?? []).map((n: { id: string; nome: string }) => [n.id, n.nome]));
  const categoriaPorSku = new Map((linhas ?? []).map((l: { sku: string | null; taxonomia_no_id: string | null }) =>
    [l.sku, categoriaPorNo.get(l.taxonomia_no_id ?? "") ?? null]));
  const produtos = montarVitrine((linhas ?? []).map((l: Record<string, unknown>) => ({
    ...l,
    marca: loja.slug==="mobis" && typeof l.marca==="string" ? marcaPublicaMobis(l.marca) : l.marca,
    preco: suprimirPreco ? null : l.preco,
    estoque: suprimirPreco ? null : l.estoque,
    imagem: imagens.get(String(l.sku)) ?? null,
  }) as never), loja.whatsapp, urlDoProduto)
    .map((produto) => ({
      ...produto, consulta_previa: modoPreviaCatalogo,
      categoria: categoriaPorSku.get(produto.sku) ?? null,
      referencias_aprovadas: codigosAprovadosPorSku.get(produto.sku) ?? [],
    }));

  const paginasPorSku: Record<string, { slug: string; titulo: string; modelo: string; status: string; indexavel: boolean; motorizacao: string|null; ano_inicial: number|null; ano_final:number|null }[]> = {};
  if (loja.slug === "mobis" && idsPublicados.length) {
    let aq = sb.from("produto_aplicacoes")
      .select("produto_id,pagina_slug,pagina_titulo,modelo,status,pagina_indexavel,motorizacao,ano_inicial,ano_final")
      .eq("loja_id", loja.id).in("produto_id", idsPublicados).not("pagina_slug", "is", null);
    aq = aq.eq("status", "aprovado").eq("pagina_indexavel", true);
    const { data: aps } = await aq.limit(1500);
    const skusDosIds = new Map((pub ?? []).map((p: { id: string; sku?: string | null }) => [p.id, p.sku]));
    for (const a of aps ?? []) {
      const sku = skusDosIds.get(a.produto_id);
      if (!sku || !a.pagina_slug || !a.pagina_titulo) continue;
      (paginasPorSku[sku] ??= []).push({
        slug: a.pagina_slug, titulo: a.pagina_titulo, modelo: a.modelo, status: a.status,
        // Igual à ficha individual: flag legada não comprova autoridade SEO.
        indexavel: false,
        motorizacao:a.motorizacao,ano_inicial:a.ano_inicial,ano_final:a.ano_final,
      });
    }
    // Ordem estável ao clicar na foto: HR -> Bongo -> demais; nunca escolher
    // aplicação aleatória baseada na ordem retornada pelo Postgres.
    for (const paginas of Object.values(paginasPorSku))
      paginas.sort((a, b) => a.modelo.localeCompare(b.modelo, "pt-BR"));
  }

  // banners de oferta no ar (loja_banners): só produto publicado e dentro do período; falha aqui não derruba a vitrine
  const { data: bn } = await sb.rpc("banners_da_vitrine", { p_loja: loja.id });
  const bannersRaw = montarBanners(Array.isArray(bn) ? bn : [], loja.whatsapp, urlDoProduto);
  const banners = suprimirPreco ? bannersRaw.map(b => ({ ...b, preco: null })) : bannersRaw;
  // tema da loja (cores/fonte/logo/ícone); sem tema salvo => perfil padrão. As variáveis CSS são calculadas aqui, de valores já validados.
  const { data: tm } = await sb.from("loja_tema").select("cor_primaria, cor_destaque, cor_bloco, fonte, logo_url, icone_url").eq("loja_id", loja.id).maybeSingle();
  const fonteTema = (FONTES as readonly string[]).includes(tm?.fonte) ? (tm!.fonte as Fonte) : "inter";
  const cores = tm ? { primaria: tm.cor_primaria, destaque: tm.cor_destaque, bloco: tm.cor_bloco } : PERFIS.azul_conecta;
  const tema = { variaveis: variaveisCss(cores, fonteTema), logo_url: tm?.logo_url ?? null, icone_url: tm?.icone_url ?? null };
  // Logotipos de montadoras: nunca substituir por marcas artificiais.
  // Só expor imagem liberada individualmente e com origem/direito registrados.
  const logos_montadoras:Record<string,string>={};
  if(loja.slug==="mobis"){
    const {data:midias}=await sb.from("veiculo_midias")
      .select("montadora_id,logo_png_url,logo_direito_uso")
      .eq("loja_id",loja.id).eq("logo_aprovado",true).eq("status","aprovado")
      .not("logo_png_url","is",null).not("logo_direito_uso","is",null).limit(40);
    const aprovadas=(midias??[]).filter(x=>typeof x.logo_direito_uso==="string"&&x.logo_direito_uso.trim().length>3
      &&typeof x.logo_png_url==="string"&&/^https:\/\//.test(x.logo_png_url));
    const ids=[...new Set(aprovadas.map(x=>x.montadora_id).filter(Boolean))];
    if(ids.length){
      const {data:nomes}=await sb.from("montadoras").select("id,nome").in("id",ids);
      const porId=new Map((nomes??[]).map(x=>[x.id,x.nome]));
      for(const imagem of aprovadas){
        const nome=porId.get(imagem.montadora_id);
        if(nome&&!logos_montadoras[nome])logos_montadoras[nome]=imagem.logo_png_url;
      }
    }
  }
  // Rodapé público: somente informações institucionais e políticas formalmente aprovadas.
  // Ausência, erro ou rascunho => null; jamais divulgar contatos ou textos não revisados.
  const { data: politicasAprovadas } = await sb.from("loja_politicas")
    .select("razao_social, cnpj, endereco, telefone, email_contato, privacidade_texto, troca_devolucao_texto, entrega_texto, garantia_texto, termos_texto")
    .eq("loja_id", loja.id).eq("status", "aprovada").maybeSingle();
  // Layout público: somente ponteiro publicado + cinco IDs conhecidos.
  // Nunca enviar versões, editores, autores, auditoria ou campos do Bling.
  const padrao = ["banner","montadoras","taxonomia","catalogo","empresa"];
  let layout = { blocos: padrao, intervalo_segundos: 6, tipografia: "ma-display" };
  if (loja.slug === "mobis") {
    const {data: atual} = await sb.from("loja_layout_publicado")
      .select("versao_id").eq("loja_id",loja.id).maybeSingle();
    if (atual?.versao_id) {
      const {data: versao} = await sb.from("loja_layout_versoes")
        .select("blocos,intervalo_segundos,tipografia").eq("loja_id",loja.id).eq("id",atual.versao_id).not("aprovado_em","is",null).maybeSingle();
      const ids = versao?.blocos;
      if(Array.isArray(ids) && ids.length === 5 &&
        ids.every((x:unknown)=>typeof x==="string" && padrao.includes(x)) &&
        new Set(ids).size===5) {
        layout = {blocos:ids,intervalo_segundos:
          Number.isInteger(versao?.intervalo_segundos)&&versao.intervalo_segundos>=4&&versao.intervalo_segundos<=15
            ?versao.intervalo_segundos:6,tipografia:["ma-display","moderna","classica"].includes(versao?.tipografia)?versao.tipografia:"ma-display"};
      }
    }
  }
  // Exposição mínima: somente os cinco tokens da paleta APROVADA e PUBLICADA.
  // Sem ponteiro publicado, a vitrine continua com a identidade institucional do CSS,
  // mesmo que exista um tema legado, rascunho ou proposta de IA no Dashboard.
  let paleta:Record<string,string>|null=null;
  if(loja.slug==="mobis"){
    const {data: atual}=await sb.from("loja_paleta_publicada")
      .select("versao_id").eq("loja_id",loja.id).maybeSingle();
    if(atual?.versao_id){
      const {data: publicavel}=await sb.from("loja_paleta_versoes")
        .select("cor_fundo,cor_superficie,cor_texto,cor_botao,cor_acento,aprovado_em")
        .eq("loja_id",loja.id).eq("id",atual.versao_id).not("aprovado_em","is",null).maybeSingle();
      const campos=["cor_fundo","cor_superficie","cor_texto","cor_botao","cor_acento"] as const;
      if(publicavel&&campos.every(c=>typeof publicavel[c]==="string"&&/^#[0-9a-f]{6}$/.test(publicavel[c])))
        paleta=Object.fromEntries(campos.map(c=>[c,publicavel[c]]));
    }
  }
  return json({ loja: { nome: loja.nome, slug: loja.slug, ...faseCliente, whatsapp: /^55\d{10,11}$/.test(String(loja.whatsapp ?? "").replace(/\D/g, "")) ? String(loja.whatsapp).replace(/\D/g, "") : null }, tema, layout, paleta, logos_montadoras, politicas: politicasAprovadas ?? null, produtos, paginas_aplicacao: paginasPorSku, banners, total: count ?? produtos.length, pagina, por_pagina: POR_PAGINA, veiculos: opcoesVeiculo(apls), tipos: tiposDoVeiculo(apls), ficha, categorias, categorias_cascata, marcas_publicas, filtros: filtros ?? null });
});
