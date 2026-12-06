import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase.ts";
import type { Loja } from "../lib/dados.ts";
import { mensagemVisibilidade, type RespostaVisibilidade } from "../lib/visibilidade.ts";
import { alternar, alternarTodos, erroAutomacao, mensagemAutomacao, textoLote } from "../lib/automacao.ts";
import { despublicar, publicar } from "../lib/contextoPagina.ts";
import { mapaDoCatalogo } from "../lib/mapaPagina.ts";
import { resumoDoLote } from "../lib/catalogoExperiencia.ts";
import { TAMANHO_LOTE_CATALOGO, expressaoBuscaCatalogo, juntarProdutosPorId, existemMaisProdutos, termoBuscaOem } from "../lib/catalogoPaginacao.ts";
import { EnriquecerCatalogo } from "../componentes/EnriquecerCatalogo.tsx";
import { ContextoMcpLocal, useContextoMcpLocal } from "../componentes/ContextoMcpLocal.tsx";
import { reconciliarContexto, type ContextoRecuperavel } from "../lib/contextoRecuperavel.ts";
import { Icone } from "../componentes/Icone.tsx";
import { GaleriaProduto } from "../componentes/GaleriaProduto.tsx";
import "./catalogo-workspace.css";
import { IconePeca } from "../componentes/IconePeca.tsx";
import { IconeMA } from "../componentes/IconeMA.tsx";
import { MAFacetasCatalogo } from "../componentes/MAFacetasCatalogo.tsx";
import { interpretarFacetasMA, SEM_FILTRO_MA, type FiltroGlobalMA, type FacetasMA } from "../lib/maFacetas.ts";
import { iconeMAParaPeca } from "../lib/maIcones.ts";
import { iconeDaCategoria } from "../lib/icones.ts";
import { pedirAoNanoNaConversa } from "../lib/contextoPagina.ts";
import { publicarSelecao } from "../lib/contextoVivo.ts";
import { montarPedidoCorrecao as montarPedidoCorrecaoCadastro } from "../lib/correcaoCadastro.ts";
import { montarPedidoCorrecao, pendenciasDaFicha } from "../lib/pedidoCorrecao.ts";
import { camposFaltando, contagens, filtrar, ROTULO_FILTRO, semCategoria, situacaoTexto, type Filtro, type LinhaPlanilha } from "../lib/planilha.ts";

type Produto = LinhaPlanilha & { preco: number | null; estoque: number | null; publicado: boolean; imagemPrincipal: string | null };
type No = { id: string; pai_id: string | null; nome: string; slug?: string | null };
const FILTROS: Filtro[] = ["todos", "sem_categoria", "incompletos", "inativos", "sem_no"];
const brl = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export function Catalogo({ loja, usuarioId }: { loja: Loja; usuarioId?:string }) {
  const [itens, setItens] = useState<Produto[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const contexto=useContextoMcpLocal(usuarioId,loja.id,"catalogo");
  const [resultadoContexto,setResultadoContexto]=useState("");
  const [versaoContexto,setVersaoContexto]=useState(0);
  const [recuperandoContexto,setRecuperandoContexto]=useState(false);
  const restaurar=useRef<ContextoRecuperavel|null>(null);
  const [idsRecorte,setIdsRecorte]=useState<string[]|null>(null);
  const impedirCompartilhar=useRef(false);
  const [pausados, setPausados] = useState<Set<string>>(new Set());
  const [alvoIndividual,setAlvoIndividual]=useState<string|null>(null);
  const [aberturaEnriquecer,setAberturaEnriquecer]=useState(0);
  const [enriquecendo,setEnriquecendo]=useState(false);
  const painelEnriquecer=useRef<HTMLDivElement>(null);
  const [marcaRecorte,setMarcaRecorte]=useState("");
  const [sistemaRecorte,setSistemaRecorte]=useState("");
  const [globais,setGlobais]=useState<FiltroGlobalMA>({...SEM_FILTRO_MA});
  const [facetas,setFacetas]=useState<FacetasMA|null>(null);
  const [avisoFacetas,setAvisoFacetas]=useState("");
  const filtroGlobalAtivo=!!(globais.marca||globais.montadora||globais.categoria);
  // Sistema de enriquecimento indexado: o Nano precisa saber o que o lojista seleciona, então o compartilhamento NASCE LIGADO e lembra a escolha (por loja).
  // O interruptor continua visível: o lojista pode desligar, e a escolha dele é respeitada nas próximas sessões.
  const chaveCompartilhar = `nano:contexto:compartilhar:${loja.id}`;
  const [compartilhar, setCompartilharEstado] = useState(() => { try { return localStorage.getItem(chaveCompartilhar) !== "0"; } catch { return true; } });
  const setCompartilhar = (v: boolean) => { setCompartilharEstado(v); try { localStorage.setItem(chaveCompartilhar, v ? "1" : "0"); } catch { /* sem armazenamento: vale só nesta sessão */ } };
  const jaPublicou = useRef(false); // não publica "seleção vazia" só por abrir a tela: isso apagaria o produto aberto pela extensão no Bling
  const [avisoContexto, setAvisoContexto] = useState("");
  const [statusContexto, setStatusContexto] = useState(""); // confirmação REAL do servidor (versão gravada), nunca presumida
  const estadoContexto = useRef({ versao: 0 });
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const buscaInicial = () => {
    const texto = typeof window !== "undefined" ? new URLSearchParams((window.location.hash.split("?")[1] ?? "")).get("q") : null;
    return (texto ?? "").slice(0, 80);
  };
  const [busca, setBusca] = useState(buscaInicial);
  const [buscaAplicada, setBuscaAplicada] = useState(buscaInicial);
  const [modoBusca, setModoBusca] = useState<"texto" | "oem">("texto");
  const [avisoOem, setAvisoOem] = useState("");
  const [totalBanco, setTotalBanco] = useState<number | null>(null);
  const [proximoOffset, setProximoOffset] = useState(0);
  const [ultimoLote, setUltimoLote] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [erroConsulta, setErroConsulta] = useState("");
  const sequenciaConsulta = useRef(0);
  useEffect(() => {
    if (!compartilhar || impedirCompartilhar.current) return;
    if (!jaPublicou.current && selecionados.size === 0) return;
    jaPublicou.current = true;
    const t = window.setTimeout(() => {
      void publicarSelecao((a) => supabase.rpc("contexto_registrar", a) as unknown as Promise<{ data: unknown; error: unknown }>, loja.id, [...selecionados], estadoContexto.current)
        .then((r) => { setAvisoContexto(r.ok ? "" : `Não foi possível compartilhar a seleção com o Nano agora (${r.erro ?? "erro"}).`); setStatusContexto(r.ok ? (selecionados.size ? `Compartilhado com o Nano: ${selecionados.size} produto(s), versão ${estadoContexto.current.versao}.` : `Compartilhamento ligado; nenhuma seleção (versão ${estadoContexto.current.versao}).`) : ""); });
    }, 400);
    return () => window.clearTimeout(t);
  }, [compartilhar, selecionados, loja.id]);
  const [vista, setVista] = useState<"tabela" | "cartoes">(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches ? "cartoes" : "tabela");
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [obsFicha, setObsFicha] = useState("");
  const [noSugerido, setNoSugerido] = useState("");
  const [form, setForm] = useState({ marca: "", gtin: "", pesoKg: "", descricaoCurta: "", fonte: "" });
  const [corrigindo, setCorrigindo] = useState(false);
  const [msgCorrecao, setMsgCorrecao] = useState<{ ok: boolean; texto: string } | null>(null);
  const [categorias, setCategorias] = useState<Map<string, string>>(new Map());
  const [nos, setNos] = useState<Map<string, No>>(new Map());
  const carregar = useCallback(async (offset = 0) => {
    // Qualquer nova consulta invalida as respostas anteriores, incluindo troca de loja.
    const chamada = ++sequenciaConsulta.current;
    const inicial = offset === 0;
    setCarregando(true);
    setErroConsulta("");
    if (inicial) {
      setItens(null);
      setTotalBanco(null);
      setProximoOffset(0);
      setUltimoLote(0);
      setSelecionados(new Set());
      setPausados(new Set());
      setCategorias(new Map());
      setNos(new Map());
    }
    const codigoFiltro = expressaoBuscaCatalogo(buscaAplicada);
    let idsOemJanela: string[] | null = null;
    let totalOem: number | null = null;
    let paginaGlobal:FacetasMA|null=null;
    if(loja.slug==="mobis"&&!idsRecorte){
      try{
        const r=await supabase.rpc("ma_catalogo_facetas",{p_loja:loja.id,p_busca:buscaAplicada.slice(0,80),p_modo:modoBusca,p_marca:globais.marca||null,p_montadora:globais.montadora||null,p_categoria:globais.categoria||null,p_offset:offset});
        if(sequenciaConsulta.current!==chamada)return;
        paginaGlobal=r.error?null:interpretarFacetasMA(r.data);
        setFacetas(paginaGlobal);setAvisoFacetas(paginaGlobal?"":"Filtros globais indisponíveis; pesquisa normal mantém apenas o espelho autorizado.");
      }catch{if(sequenciaConsulta.current!==chamada)return;setFacetas(null);setAvisoFacetas("Não foi possível confirmar os filtros globais.");}
      if(filtroGlobalAtivo&&!paginaGlobal){setErroConsulta("Filtro global não confirmado. Limpe os filtros ou tente novamente.");setCarregando(false);return;}
      if(filtroGlobalAtivo&&paginaGlobal){
        if(!paginaGlobal.ids.length){if(inicial)setItens([]);setTotalBanco(paginaGlobal.total);setUltimoLote(0);setCarregando(false);return;}
      }
    }else{setFacetas(null);setAvisoFacetas("");}
    if (modoBusca === "oem" && !idsRecorte && !filtroGlobalAtivo) {
      const codigo = termoBuscaOem(buscaAplicada);
      if (!codigo) {
        setItens([]);setTotalBanco(0);setProximoOffset(0);setUltimoLote(0);
        setAvisoOem("Digite um código OEM ou fragmento da referência original.");
        setCarregando(false);return;
      }
      try {
        // Consulta TODO o espelho de referências para o código, não somente os
        // produtos da primeira página. Uma fonte candidata não vira homologação.
        const [codigos, aplicacoes] = await Promise.all([
          supabase.from("produto_codigos").select("produto_id").eq("loja_id",loja.id)
            .eq("tipo","oem").ilike("valor",`%${codigo}%`).limit(500),
          supabase.from("produto_aplicacoes").select("produto_id").eq("loja_id",loja.id)
            .ilike("codigo_oem",`%${codigo}%`).limit(500),
        ]);
        if (codigos.error || aplicacoes.error)
          throw new Error("A consulta de referências OEM está indisponível.");
        const idsOem = [...new Set([...(codigos.data??[]),...(aplicacoes.data??[])]
          .map((c:{produto_id:string})=>c.produto_id))].sort();
        totalOem = idsOem.length;
        idsOemJanela=idsOem.slice(offset,offset+TAMANHO_LOTE_CATALOGO);
        setAvisoOem((codigos.data?.length??0)>=500 || (aplicacoes.data?.length??0)>=500
          ? "Busca OEM parcial (limite de 500 referências por fonte). Refine o código." :
          "Referências OEM são localizadores de candidatos; confira status e evidências antes de afirmar aplicação.");
        if (idsOemJanela.length===0) {
          if (offset===0) setItens([]);
          setTotalBanco(totalOem);setUltimoLote(0);setProximoOffset(offset);
          setCarregando(false);return;
        }
      } catch {
        setErroConsulta("Não foi possível conferir OEM no banco de evidências. Nenhuma equivalência foi presumida.");
        setCarregando(false);return;
      }
    } else setAvisoOem("");
    let produtosQuery = supabase.from("produtos")
      .select("id, sku, nome, preco, estoque, publicado, marca, gtin, peso_kg, descricao_curta, descricao_complementar, categoria_bling_id, situacao, taxonomia_no_id", { count: "exact" })
      .eq("loja_id", loja.id)
      .order("nome", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .range(idsRecorte||filtroGlobalAtivo?0:modoBusca === "oem" ? 0 : offset,
        idsRecorte?100:(filtroGlobalAtivo||modoBusca === "oem" ? 0 : offset) + TAMANHO_LOTE_CATALOGO - 1);
    if (idsRecorte) produtosQuery=produtosQuery.in("id",idsRecorte);
    else if(filtroGlobalAtivo&&paginaGlobal)produtosQuery=produtosQuery.in("id",paginaGlobal.ids);
    else if (modoBusca === "oem" && idsOemJanela) produtosQuery = produtosQuery.in("id",idsOemJanela);
    else if (codigoFiltro) produtosQuery = produtosQuery.or(codigoFiltro);
    try {
      const [prod, cats, tx] = await Promise.all([
        produtosQuery,
        inicial ? supabase.from("bling_categorias").select("bling_id, nome").eq("loja_id", loja.id).limit(2000) : Promise.resolve(null),
        inicial ? supabase.from("taxonomia_nos").select("id, pai_id, nome, slug").eq("perfil_ramo", loja.perfil_ramo).limit(2000) : Promise.resolve(null),
      ]);
      if (sequenciaConsulta.current !== chamada) return;
      if (prod.error || !Array.isArray(prod.data)) {
        setErroConsulta("Falha ao consultar produtos do espelho. A lista anterior não foi alterada no Bling.");
        return;
      }
      const registros = prod.data as Omit<Produto, "imagens">[];
      const ids = registros.map(p => p.id);
      // Consultar imagens/pausas apenas para os SKUs desta página — nunca carregar a loja inteira.
      const [imagens, pausas] = ids.length ? await Promise.all([
        supabase.from("produto_imagens").select("produto_id,url,principal,aprovada,direitos_confirmados_em")
          .eq("loja_id", loja.id).in("produto_id", ids).is("removida_em",null).limit(5000),
        supabase.from("produto_automacao").select("produto_id").eq("loja_id", loja.id).eq("pausado", true).in("produto_id", ids),
      ]) : [{ data: [], error: null }, { data: [], error: null }];
      if (sequenciaConsulta.current !== chamada) return;
      if (imagens.error || pausas.error) {
        setErroConsulta("Produtos consultados, mas não foi possível conferir todas as imagens ou pausas. Confira antes de publicar.");
      }
      const comImagem = new Map<string, number>();
      const miniaturas = new Map<string,{url:string;principal:boolean}>();
      for (const img of (imagens.data ?? []) as {
        produto_id:string;url:string;principal:boolean;aprovada:boolean;direitos_confirmados_em:string|null
      }[]) {
        comImagem.set(img.produto_id,(comImagem.get(img.produto_id)??0)+1);
        if (img.aprovada && img.direitos_confirmados_em && img.url?.startsWith("https://")) {
          const atual=miniaturas.get(img.produto_id);
          if(!atual || (img.principal && !atual.principal))
            miniaturas.set(img.produto_id,{url:img.url,principal:img.principal});
        }
      }
      const lote = registros.map(p => ({...p,imagens:comImagem.get(p.id)??0,
        imagemPrincipal:miniaturas.get(p.id)?.url??null}));
      setItens(atual => inicial ? lote : juntarProdutosPorId(atual ?? [], lote));
      if(inicial&&restaurar.current&&idsRecorte){
        const r=reconciliarContexto(restaurar.current,registros.map(p=>({id:p.id,situacao:p.situacao})));
        setSelecionados(new Set(r.produtos));setFichaId(r.ficha);
        setResultadoContexto(`${r.produtos.length} produto(s) conferido(s), ${r.omitidos} indisponível(is). Recorte recuperado por ID, sem compartilhar com o Nano. Selecione um agente novamente.`);
        restaurar.current=null;setRecuperandoContexto(false);
      }
      setTotalBanco(filtroGlobalAtivo&&paginaGlobal?paginaGlobal.total:totalOem ?? prod.count ?? null);
      setUltimoLote(idsOemJanela ? idsOemJanela.length : registros.length);
      setProximoOffset(offset + (idsOemJanela ? idsOemJanela.length : registros.length));
      const novosPausados = (pausas.data ?? []).map(x => x.produto_id as string);
      setPausados(atual => inicial ? new Set(novosPausados) : new Set([...atual, ...novosPausados]));
      if (inicial) {
        if (cats?.error || tx?.error) setErroConsulta("Produtos consultados, mas categorias ou taxonomia estão temporariamente indisponíveis.");
        setCategorias(new Map((cats?.data ?? []).map((c: { bling_id: string; nome: string }) => [String(c.bling_id), c.nome])));
        setNos(new Map((tx?.data ?? []).map((n: No) => [n.id, n])));
      }
    } catch {
      if (sequenciaConsulta.current === chamada) setErroConsulta("Não foi possível acessar o espelho. Confira a conexão e tente novamente.");
    } finally {
      if (sequenciaConsulta.current === chamada) {setCarregando(false);if(restaurar.current){restaurar.current=null;setRecuperandoContexto(false);setResultadoContexto("Recuperação não confirmada. Nenhum produto restaurado.");}}
    }
  }, [loja.id, loja.perfil_ramo, loja.slug, buscaAplicada, modoBusca, idsRecorte, globais, filtroGlobalAtivo]);
  useEffect(() => {
    void carregar(0);
    return () => { sequenciaConsulta.current++; };
  }, [carregar]);
  useEffect(() => {
    const timer = window.setTimeout(() => setBuscaAplicada(busca.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [busca]);
  useEffect(() => { setObsFicha(""); setNoSugerido(""); setForm({ marca: "", gtin: "", pesoKg: "", descricaoCurta: "", fonte: "" }); setMsgCorrecao(null); }, [fichaId]);
  useEffect(() => { setFichaId(null); setSelecionados(new Set()); setBusca(buscaInicial()); setBuscaAplicada(buscaInicial()); }, [loja.id]);
  useEffect(() => {
    if (!fichaId) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") setFichaId(null); };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [fichaId]);

  async function alterar(p: Produto, publicar: boolean) {
    setOcupado(p.id); setMsg(null);
    const { data, error } = await supabase.rpc("produto_visibilidade", { p_produto: p.id, p_publicar: publicar });
    setOcupado(null);
    if (error) setMsg({ ok: false, texto: error.code === "42501" ? "Só o lojista da loja pode mostrar ou ocultar produtos." : "Não foi possível atualizar o produto." });
    else { setMsg(mensagemVisibilidade(data as RespostaVisibilidade, publicar)); void carregar(); }
  }

  async function automacao(pausar: boolean) {
    const ids = [...selecionados];
    if (ids.length === 0) return;
    setOcupado("lote"); setMsg(null);
    const { error } = await supabase.rpc("automacao_pausar", { p_produtos: ids, p_pausar: pausar, p_motivo: null });
    setOcupado(null);
    if (error) setMsg({ ok: false, texto: erroAutomacao(error.code, ids.length) });
    else { setMsg({ ok: true, texto: mensagemAutomacao(pausar, ids.length) }); setSelecionados(new Set()); void carregar(); }
  }
  const idsListados = new Set(categorias.keys());
  const mapa = useMemo(() => {
    if (!itens || totalBanco === null || itens.length < totalBanco || buscaAplicada !== "") return null;
    const ids = new Set(categorias.keys());
    const faltando: Record<string, number> = {};
    for (const p of itens) for (const f of camposFaltando(p)) faltando[f] = (faltando[f] ?? 0) + 1;
    const porNo = new Map<string, number>();
    for (const p of itens) if (p.taxonomia_no_id) porNo.set(p.taxonomia_no_id, (porNo.get(p.taxonomia_no_id) ?? 0) + 1);
    return mapaDoCatalogo({
      total: itens.length, publicados: itens.filter((p) => p.publicado).length, inativos: itens.filter((p) => p.situacao !== "A").length,
      semCategoria: itens.filter((p) => semCategoria(p, ids)).length, semLugarNaTaxonomia: itens.filter((p) => p.taxonomia_no_id == null).length,
      incompletos: itens.filter((p) => camposFaltando(p).length > 0).length, faltando,
      porNo: [...nos.values()].map((n) => ({ id: n.id, pai_id: n.pai_id, nome: n.nome, slug: n.slug ?? null, produtos: porNo.get(n.id) ?? 0 })),
    });
  }, [itens, categorias, nos, totalBanco, buscaAplicada]);
  useEffect(() => { if (mapa) publicar("/catalogo", "Catálogo", mapa); return () => despublicar("/catalogo"); }, [mapa]);
  const totais = contagens(itens ?? [], idsListados);
  const recorte = filtrar(itens ?? [], filtro, idsListados);
  const sistemaDoProduto=(p:Produto)=>{
    let n=p.taxonomia_no_id?nos.get(p.taxonomia_no_id):undefined;
    const visitados=new Set<string>();
    while(n?.pai_id&&nos.has(n.pai_id)&&!visitados.has(n.id)){visitados.add(n.id);n=nos.get(n.pai_id);}
    return n;
  };
  const marcasRecorte=[...new Set(recorte.map(p=>p.marca).filter((m):m is string=>!!m?.trim()))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  const sistemasRecorte=[...new Map(recorte.flatMap(p=>{const n=sistemaDoProduto(p);return n?[[n.id,n] as const]:[]})).values()].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
  const marcaAtual=marcasRecorte.includes(marcaRecorte)?marcaRecorte:"";
  const sistemaAtual=sistemasRecorte.some(n=>n.id===sistemaRecorte)?sistemaRecorte:"";
  const visiveis = facetas||filtroGlobalAtivo?recorte:recorte.filter(p=>(!marcaAtual||p.marca===marcaAtual)&&(!sistemaAtual||sistemaDoProduto(p)?.id===sistemaAtual));
  const elegivelMcp=(p:Produto)=>p.situacao==="A"&&!pausados.has(p.id)&&!erroConsulta&&!carregando&&!recuperandoContexto;
  const alvoProduto=itens?.find(p=>p.id===alvoIndividual);
  const idsMcp=alvoIndividual?(alvoProduto&&elegivelMcp(alvoProduto)?[alvoProduto.id]:[]):(itens??[]).filter(p=>selecionados.has(p.id)&&elegivelMcp(p)).map(p=>p.id);
  function abrirEnriquecimento(p?:Produto){
    if(enriquecendo||recuperandoContexto||(p&&!elegivelMcp(p)))return;
    setAlvoIndividual(p?.id??null);setAberturaEnriquecer(v=>v+1);
  }
  useEffect(()=>{if(aberturaEnriquecer)painelEnriquecer.current?.scrollIntoView({block:"start",behavior:"instant"});},[aberturaEnriquecer]);
  const iconeProduto=(p:Produto)=>{const n=p.taxonomia_no_id?nos.get(p.taxonomia_no_id):undefined;return n?iconeMAParaPeca(iconeDaCategoria(n.slug,n.nome)):"modulo.catalogo";};
  const motivoBloqueio=(p:Produto)=>p.situacao!=="A"?"Produto "+situacaoTexto(p.situacao)+" · não elegível":pausados.has(p.id)?"Automação pausada":erroConsulta||carregando?"Aguardando conferência do espelho":recuperandoContexto?"Recuperando contexto":"";
  function acaoEnriquecer(p:Produto){return <button type="button" className="ma-acao-enriquecer" aria-label={`Enriquecer produto ${p.sku??p.nome??""}`} disabled={enriquecendo||!elegivelMcp(p)} title={motivoBloqueio(p)||"Abre a seleção individual; não envia tarefas automaticamente"} onClick={()=>abrirEnriquecimento(p)}><IconeMA id="raiz.engineering" tamanho={26} variante="aco"/><span>Enriquecer</span></button>;}
  const faltamProdutos = !idsRecorte && itens !== null && existemMaisProdutos(itens.length, totalBanco, ultimoLote);
  const pesquisaPendente = busca.trim() !== buscaAplicada;
  const resumo = resumoDoLote(itens ?? []);
  const ficha = itens?.find((p) => p.id === fichaId) ?? null;
  async function criarPropostaCorrecao() {
    if (!ficha?.sku) { setMsgCorrecao({ ok: false, texto: "Este produto não tem SKU cadastrado." }); return; }
    const pedido = montarPedidoCorrecaoCadastro(form);
    if (!pedido.ok) { setMsgCorrecao({ ok: false, texto: pedido.erro }); return; }
    setCorrigindo(true); setMsgCorrecao(null);
    try {
      const { data, error } = await supabase.functions.invoke("assistente", { body: { loja_id: loja.id, acao: "chat_corrigir_produto", sku: ficha.sku, campos: pedido.campos, fonte: pedido.fonte } });
      if (error) { let m = "Não foi possível criar a proposta."; try { const j = await (error as { context?: Response }).context?.json(); if (typeof j?.erro === "string") m = j.erro; if (Array.isArray(j?.detalhes) && j.detalhes.length) m += " " + j.detalhes.join("; "); } catch { /* mensagem segura */ } setMsgCorrecao({ ok: false, texto: m }); return; }
      setMsgCorrecao({ ok: true, texto: String(data?.resposta ?? "Proposta criada. Aprove na fila.") });
    } finally { setCorrigindo(false); }
  }
  const pedidoDaFicha = (p: Produto, sugerido = "") => ({ taxonomiaSugerida: sugerido ? nomeNo(sugerido) : undefined, sku: p.sku, nome: p.nome, marca: p.marca, gtin: p.gtin, peso_kg: p.peso_kg, imagens: p.imagens, categoria: categorias.get(p.categoria_bling_id ?? "") ?? null, taxonomia: p.taxonomia_no_id ? nomeNo(p.taxonomia_no_id) : null, descricaoVazia: camposFaltando(p).includes("descrição") });
  const idsVisiveis = visiveis.map((p) => p.id);
  function salvarContexto(ids=[...selecionados],ficha=fichaId,termo=busca,f=filtro,modo=modoBusca){
    contexto.salvar({busca:termo,filtro:f,modo,lote:10,produtos:ids,ficha,tarefas:[]});
  }
  function selecionar(ids:Set<string>){
    impedirCompartilhar.current=false;setSelecionados(ids);salvarContexto([...ids]);
  }
  function abrirFicha(id:string|null){setFichaId(id);salvarContexto([...selecionados],id);}
  function recuperarContexto(){
    if(!contexto.salvo||carregando||recuperandoContexto||enriquecendo)return;
    setAlvoIndividual(null);setMarcaRecorte("");setSistemaRecorte("");setGlobais({...SEM_FILTRO_MA});
    const c=contexto.salvo;
    impedirCompartilhar.current=true;setCompartilharEstado(false);setAvisoContexto("");setStatusContexto("");
    setVersaoContexto(v=>v+1);setSelecionados(new Set());setFichaId(null);
    setBusca(c.busca);setBuscaAplicada(c.busca);setModoBusca(c.modo);setFiltro(c.filtro as Filtro);setResultadoContexto("");
    const ids=[...new Set([...c.produtos,...(c.ficha?[c.ficha]:[])])];
    if(ids.length){restaurar.current=c;setRecuperandoContexto(true);setIdsRecorte(ids);}
    else{setIdsRecorte(null);setResultadoContexto("Pesquisa e filtros recuperados; nenhuma seleção salva.");}
  }
  const nomeNo = (id: string | null) => {
    const n = id ? nos.get(id) : undefined;
    if (!n) return "—";
    const pai = n.pai_id ? nos.get(n.pai_id) : undefined;
    return pai ? `${pai.nome} › ${n.nome}` : n.nome;
  };

  return (
    <div className={ficha ? "catalogo-workspace catalogo-workspace--com-ficha" : "catalogo-workspace"} data-catalogo-erp-layout={loja.slug==="mobis"?"ma-display":undefined}>
      {loja.slug==="mobis"&&<nav className="ma-erp-acoes" aria-label="Ações MA Display do catálogo"><button type="button" className="ma-acao-enriquecer" disabled={enriquecendo||recuperandoContexto} onClick={()=>abrirEnriquecimento()}><IconeMA id="raiz.engineering" tamanho={30} variante="aco"/><span>Enriquecer catálogo</span></button><a href="#/fila"><IconeMA id="modulo.revisao" tamanho={28} variante="aco"/><span>Porteiro</span></a><a href="#/catalogo-aplicacao"><IconeMA id="tipo.aplicacao" tamanho={28} variante="aco"/><span>Aplicações</span></a></nav>}
      <header className="catalogo-intro">
        <div>
          <span className="catalogo-sobretitulo">{loja.slug==="mobis"?<IconeMA id="modulo.catalogo" tamanho={28} variante="aco"/>:<Icone nome="catalogo" tamanho={16}/>} MA DISPLAY · INTELIGÊNCIA DE PRODUTOS · ERP BLING</span>
          <h1>Catálogo <em>técnico.</em></h1>
          <p>Explore os produtos espelhados, identifique campos pendentes e abra a ficha de cada peça. O Bling é a fonte oficial; o Nano.IA propõe complementos, sujeitos à aprovação.</p>
        </div>
        <a className="catalogo-abrir-bling" href="#/bling"><Icone nome="erp" tamanho={19} /> Conexão Bling</a>
      </header>
      <section className="catalogo-nos-blocos" aria-label="Bling, Conecta.IA e blocos da loja" data-contrato="bling-leitura-conecta-aprovacao">
        <div><strong>Espelho Bling · somente leitura</strong>
          <span>Um SKU físico, preço e saldo de origem preservados</span></div>
        <div><strong>Nós Conecta.IA</strong>
          <span>Taxonomia, OEM, aplicações, imagens e banners com evidência</span></div>
        <div><strong>Blocos da vitrine</strong>
          <span>Montadoras → sistemas → produtos aprovados → páginas por veículo</span></div>
        <div className="catalogo-nos-acoes">
          <a href="#/estudio">Propor ficha a partir de documentação →</a>
          <a href="#/catalogo-aplicacao">Revisar aplicações por veículo →</a>
          <small>O Nano prepara propostas para sua aprovação. Nenhuma operação deste bloco grava no Bling ou publica automaticamente.</small>
        </div>
      </section>
      <section className="catalogo-resumo" aria-label="Indicadores do lote carregado">
        <div>{loja.slug==="mobis"?<IconeMA id="modulo.catalogo" tamanho={38} variante="aco"/>:<Icone nome="catalogo" tamanho={22}/>}<strong>{itens === null ? "…" : resumo.carregados.toLocaleString("pt-BR")}</strong><span>Produtos carregados</span></div>
        <div>{loja.slug==="mobis"?<IconeMA id="raiz.vitrine" tamanho={38} variante="aco"/>:<Icone nome="loja" tamanho={22}/>}<strong>{itens === null ? "…" : resumo.publicados.toLocaleString("pt-BR")}</strong><span>Na vitrine</span></div>
        <div>{loja.slug==="mobis"?<IconeMA id="raiz.auditor" tamanho={38} variante="aco"/>:<Icone nome="escudo" tamanho={22}/>}<strong>{itens === null ? "…" : resumo.inativos.toLocaleString("pt-BR")}</strong><span>Inativos/excluídos</span></div>
        <div>{loja.slug==="mobis"?<IconeMA id="modulo.imagens" tamanho={38} variante="aco"/>:<Icone nome="imagem" tamanho={22}/>}<strong>{itens === null ? "…" : resumo.semImagem.toLocaleString("pt-BR")}</strong><span>Sem imagem no espelho</span></div>
      </section>
      <ContextoMcpLocal contexto={contexto} ocupado={carregando||recuperandoContexto||!!ocupado||enriquecendo} aoRecuperar={recuperarContexto} aoSalvar={()=>salvarContexto()} resultado={resultadoContexto}/>
      {idsRecorte&&<div role="note" className="catalogo-informacao">Exibindo apenas o recorte recuperado, validado pelo servidor. <button type="button" className="sec" disabled={carregando} onClick={()=>{setIdsRecorte(null);setSelecionados(new Set());setFichaId(null);setResultadoContexto("");}}>Voltar à pesquisa completa</button></div>}
      <div className="catalogo-barra">
        <label className="catalogo-pesquisa"><span>{modoBusca==="oem"?"Buscar referência OEM, inclusive proposta a confirmar":"Buscar SKU, nome, marca, GTIN e descrição em todo o espelho"}</span>
          <div><Icone nome="busca" tamanho={19} /><input type="search"
            aria-label={modoBusca==="oem"?"Buscar por código OEM":"Buscar SKU, nome, marca, GTIN ou descrição"}
            placeholder={modoBusca==="oem"?"Ex.: 26300-42040, 0K…":"SKU, nome, marca, GTIN ou descrição…"}
            value={busca} onChange={(e) => { setIdsRecorte(null);setBusca(e.target.value); setSelecionados(new Set());salvarContexto([],null,e.target.value); }} /></div>
        </label>
        <div className="catalogo-modos" role="group" aria-label="Tipo de pesquisa">
          <button type="button" className={modoBusca==="texto"?"ativo":""} aria-pressed={modoBusca==="texto"}
            onClick={()=>{setIdsRecorte(null);setModoBusca("texto");setSelecionados(new Set());setFiltro("todos");salvarContexto([],null,busca,"todos","texto");}}>Dados e descrição</button>
          <button type="button" className={modoBusca==="oem"?"ativo":""} aria-pressed={modoBusca==="oem"}
            onClick={()=>{setIdsRecorte(null);setModoBusca("oem");setSelecionados(new Set());setFiltro("todos");salvarContexto([],null,busca,"todos","oem");}}>Códigos OEM</button>
        </div>
        <div className="catalogo-modos" role="group" aria-label="Modo de visualização">
          <button type="button" className={vista === "tabela" ? "ativo" : ""} aria-pressed={vista === "tabela"} onClick={() => setVista("tabela")}><Icone nome="fila" tamanho={17} /> Tabela</button>
          <button type="button" className={vista === "cartoes" ? "ativo" : ""} aria-pressed={vista === "cartoes"} onClick={() => setVista("cartoes")}><Icone nome="caixas" tamanho={17} /> Cartões</button>
        </div>
      </div>
      <div className="catalogo-filtros" role="group" aria-label="Filtrar produtos">
        {FILTROS.map((f) => (
          <button key={f} className={filtro === f ? "" : "sec"} aria-pressed={filtro === f} onClick={() => { setFiltro(f); setSelecionados(new Set());salvarContexto([],null,busca,f); }}>
            {ROTULO_FILTRO[f]} ({totais[f]})
          </button>
        ))}
      </div>
      {loja.slug==="mobis"&&!idsRecorte&&facetas&&<MAFacetasCatalogo dados={facetas} valor={globais} ocupado={carregando||recuperandoContexto||enriquecendo} aoMudar={v=>{setAlvoIndividual(null);setFichaId(null);setSelecionados(new Set());setGlobais(v);setFiltro("todos");}}/>}
      {loja.slug==="mobis"&&avisoFacetas&&<p role="status">{avisoFacetas} {filtroGlobalAtivo&&<button type="button" className="sec" disabled={enriquecendo} onClick={()=>setGlobais({...SEM_FILTRO_MA})}>Limpar filtros globais</button>}</p>}
      {loja.slug==="mobis"&&!facetas&&!filtroGlobalAtivo&&<section className="ma-erp-filtros" aria-label="Categorias e marcas do recorte"><strong>MA DISPLAY · Categorias e marcas presentes</strong><small>Somente produtos carregados. Aplicações e montadoras são verificadas na tela Aplicações.</small><div className="ma-erp-sistemas" role="group" aria-label="Sistemas cadastrados"><button type="button" aria-pressed={!sistemaAtual} onClick={()=>setSistemaRecorte("")}><IconeMA id="sistema.todas" tamanho={28}/>Todos</button>{sistemasRecorte.map(n=><button type="button" key={n.id} aria-pressed={sistemaAtual===n.id} onClick={()=>setSistemaRecorte(n.id)}><IconeMA id={iconeMAParaPeca(iconeDaCategoria(n.slug,n.nome))} tamanho={36} apresentacao="realista"/>{n.nome}</button>)}</div><label>Marca da autopeça<select value={marcaAtual} onChange={e=>setMarcaRecorte(e.target.value)}><option value="">Todas as marcas</option>{marcasRecorte.map(m=><option key={m} value={m}>{m}</option>)}</select></label></section>}
      <p className="catalogo-informacao" role="note"><Icone nome="escudo" tamanho={18} /><span>A pesquisa é feita no espelho da <strong>sua loja</strong> em lotes de 100. Os indicadores e filtros técnicos mostram apenas os produtos <strong>já carregados</strong>; use "Carregar mais" para continuar. Custos e fornecedores não são exibidos. Publicação e pausa continuam sob aprovação do lojista.</span></p>

      {modoBusca==="oem" && avisoOem && <p className="catalogo-informacao" role="note"><Icone nome="escudo" tamanho={18}/><span>{avisoOem}</span></p>}
      <div className="catalogo-resultados" role="status">{itens === null ? "Consultando o espelho…" : `${visiveis.length} filtrado(s) entre ${itens.length} carregado(s)${totalBanco !== null ? ` · ${totalBanco.toLocaleString("pt-BR")} encontrado(s) na busca do servidor` : ""}`}{pesquisaPendente ? " · atualizando pesquisa…" : ""}</div>
      {erroConsulta && <div className="msg-erro" role="alert">{erroConsulta} <button type="button" className="sec" onClick={() => void carregar(0)}>Tentar novamente</button></div>}
      {msg && <p className={msg.ok ? "msg-ok" : "msg-erro"} role="status">{msg.texto}</p>}
      <label className="linha marcar-linha"><input type="checkbox" checked={compartilhar} onChange={(e) => { impedirCompartilhar.current=false;setCompartilhar(e.target.checked); setAvisoContexto(""); setStatusContexto(""); }} /><span>Compartilhando a seleção com o Nano (ligado por padrão; some em 30 min). Assim ele sabe qual produto você selecionou, sem digitar o SKU. Só id do produto; nada é gravado no Bling.</span></label>
      {avisoContexto && <p className="msg-erro" role="alert">{avisoContexto}</p>}
      {compartilhar && !avisoContexto && statusContexto && <p className="msg-ok" role="status">{statusContexto}</p>}
      {selecionados.size > 0 && (
        <div className="linha" role="group" aria-label="Ações para os produtos selecionados">
          <strong>{textoLote(selecionados.size)} selecionado(s)</strong>
          <button className="sec" disabled={ocupado === "lote"} onClick={() => void automacao(true)}>Parar cadastro automático</button>
          <button className="sec" disabled={ocupado === "lote"} onClick={() => void automacao(false)}>Retomar cadastro automático</button>
        </div>
      )}
      <div ref={painelEnriquecer} className="ma-erp-enriquecimento">
        {alvoIndividual&&<div className="ma-erp-alvo"><strong>Enriquecimento individual · {alvoProduto?.sku??"Produto indisponível"}</strong><button type="button" className="sec" disabled={enriquecendo} onClick={()=>abrirEnriquecimento()}>Voltar ao lote</button></div>}
        <EnriquecerCatalogo key={versaoContexto+":"+(alvoIndividual??"lote")} loja={loja} idsSelecionados={idsMcp} abertura={aberturaEnriquecer} individual={!!alvoIndividual} aoOcupado={setEnriquecendo}/>
      </div>
      {itens === null ? <p className="suave">Carregando…</p> : itens.length === 0 ? <p className="suave">Nenhum produto encontrado nesta pesquisa. Confira a busca ou a conexão com o Bling.</p> : visiveis.length === 0 ? <p className="suave">Nenhum produto corresponde à busca e ao filtro selecionados.</p> : vista === "tabela" ? (
        <div className="rolagem catalogo-rolagem">
          <table>
            <thead><tr><th><input type="checkbox" aria-label="Selecionar todos" checked={idsVisiveis.length > 0 && idsVisiveis.every((i) => selecionados.has(i))} onChange={() => selecionar(alternarTodos(selecionados, idsVisiveis))} style={{ width: 20, minHeight: 20 }} /></th><th>SKU</th><th>Foto</th><th>Nome — clique para abrir ficha</th><th>Marca</th><th>Categoria no Bling</th><th>Lugar na taxonomia</th><th>Preço</th><th>Estoque</th><th>Falta</th><th>Ficha</th><th>Site</th></tr></thead>
            <tbody>{visiveis.map((p) => (
              <tr key={p.id}><td><input type="checkbox" aria-label={`Selecionar ${p.sku ?? p.nome ?? "produto"}`} checked={selecionados.has(p.id)} onChange={() => selecionar(alternar(selecionados, p.id))} style={{ width: 20, minHeight: 20 }} /></td><td className="mono">{p.sku ?? "—"}</td>
                <td><button type="button" className="catalogo-foto-abrir"
                  aria-label={`Abrir galeria de ${p.nome??p.sku??"produto"}`}
                  onClick={()=>abrirFicha(p.id)}>{p.imagemPrincipal
                    ? <img src={p.imagemPrincipal} loading="lazy" referrerPolicy="no-referrer" alt=""/>
                    : loja.slug==="mobis"?<IconeMA id={iconeProduto(p)} tamanho={42} variante="aco" titulo="Categoria — sem foto aprovada"/>:<Icone nome="imagem" tamanho={24}/>}</button></td>
                <td><button type="button" className="catalogo-nome-abrir" onClick={()=>abrirFicha(p.id)}
                  title="Abrir ficha, aplicações e imagens deste produto">{p.nome??"Produto sem nome"}</button>{p.situacao !== "A" && <>{" "}<span className="selo atencao">{situacaoTexto(p.situacao)}</span></>}{pausados.has(p.id) && <>{" "}<span className="selo atencao">automação parada</span></>}</td><td>{p.marca ?? "—"}</td>
                <td>{semCategoria(p, idsListados) ? <span className="selo atencao">sem categoria</span> : categorias.get(p.categoria_bling_id ?? "") ?? "—"}</td><td>{p.taxonomia_no_id ? nomeNo(p.taxonomia_no_id) : <span className="selo atencao">sem lugar</span>}</td><td>{brl(p.preco)}</td><td>{p.estoque ?? "—"}</td>
                <td>{camposFaltando(p).length === 0 ? <span className="selo ok">sem lacunas verificadas</span> : camposFaltando(p).join(", ")}</td>
                <td><button type="button" className="sec" onClick={() => abrirFicha(p.id)}>Ver ficha</button>{loja.slug==="mobis"&&<>{acaoEnriquecer(p)}{motivoBloqueio(p)&&<small className="ma-erp-bloqueio">{motivoBloqueio(p)}</small>}</>}</td>
                <td>
                  <span className={`selo ${p.publicado ? "ok" : "atencao"}`}>{p.publicado ? "visível" : "oculto"}</span>{" "}
                  {p.publicado && p.sku && <a className="catalogo-site-link"
                    href={`#/p/${encodeURIComponent(loja.slug)}/${encodeURIComponent(p.sku)}`}
                    title="Abrir a página pública do produto">Ver no site</a>}
                  {p.publicado
                    ? <button className="sec" disabled={ocupado === p.id} onClick={() => void alterar(p, false)}>Ocultar do site</button>
                    : <button disabled={ocupado === p.id} onClick={() => void alterar(p, true)}>Mostrar no site</button>}
                </td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="catalogo-grade" aria-label="Produtos em cartões">
          {visiveis.map((p) => (
            <article className="catalogo-produto" data-ma-produto={loja.slug==="mobis"?"true":undefined} key={p.id}>
              <div className="catalogo-produto-topo">
                <button type="button" className="catalogo-produto-icone catalogo-foto-cartao"
                  aria-label={`Abrir imagens de ${p.nome??p.sku??"produto"}`} onClick={()=>abrirFicha(p.id)}>
                  {p.imagemPrincipal ? <img src={p.imagemPrincipal} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    : loja.slug==="mobis"?<IconeMA id={iconeProduto(p)} tamanho={52} variante="aco" titulo="Categoria — sem foto aprovada"/>:<Icone nome="imagem" tamanho={29}/>}</button>
                <span className={`selo ${p.situacao === "A" ? "ok" : "atencao"}`}>{situacaoTexto(p.situacao)}</span>
              </div>
              <span className="catalogo-sku">{loja.slug==="mobis"&&<IconeMA id="tipo.sku" tamanho={22} variante="aco"/>}{p.sku ?? "SKU não cadastrado"}{loja.slug==="mobis"&&!p.imagemPrincipal&&<small> · Sem foto aprovada</small>}</span>
              <h2><button type="button" className="catalogo-nome-abrir" onClick={()=>abrirFicha(p.id)}>{p.nome??"Produto sem nome"}</button></h2>
              <span className="catalogo-marca">{p.marca ?? "Marca pendente"}</span>{loja.slug==="mobis"&&<span className="ma-erp-categoria"><IconeMA id={iconeProduto(p)} tamanho={28} variante="aco"/>{p.taxonomia_no_id&&nos.has(p.taxonomia_no_id)?nomeNo(p.taxonomia_no_id):"Taxonomia a conferir"}</span>}
              <div className="catalogo-produto-numeros">
                <div><small>Preço no espelho</small><strong>{brl(p.preco)}</strong></div>
                <div><small>Estoque no espelho</small><strong>{p.estoque ?? "—"}</strong></div>
              </div>
              <div className="catalogo-produto-avisos">
                <span className={`selo ${p.publicado ? "ok" : "atencao"}`}>{p.publicado ? "Visível no site" : "Oculto no site"}</span>
                {pausados.has(p.id) && <span className="selo atencao">Automação pausada</span>}
                {camposFaltando(p).length > 0 && <span className="selo atencao">Falta: {camposFaltando(p).slice(0,3).join(", ")}{camposFaltando(p).length > 3 ? "…" : ""}</span>}
              </div>
              <div className="catalogo-produto-acoes">
                <label><input type="checkbox" aria-label={`Selecionar ${p.sku??p.nome??"produto"}`} checked={selecionados.has(p.id)} onChange={() => selecionar(alternar(selecionados, p.id))} /> Selecionar</label>
                <button type="button" className="sec" onClick={() => abrirFicha(p.id)}>{loja.slug==="mobis"&&<IconeMA id="tipo.componente" tamanho={25}/>}Ver ficha técnica</button>{loja.slug==="mobis"&&<div className="ma-erp-individual">{acaoEnriquecer(p)}{motivoBloqueio(p)&&<small className="ma-erp-bloqueio">{motivoBloqueio(p)}</small>}</div>}
                <a className="sec" href={"#/studio?produto="+encodeURIComponent(p.id)}>Abrir no Studio</a>
                {p.publicado && p.sku && <a className="sec"
                  href={`#/p/${encodeURIComponent(loja.slug)}/${encodeURIComponent(p.sku)}`}>Ver no site</a>}
                {p.sku && <a className="sec" href={"#/ferramentas?sku="+encodeURIComponent(p.sku)}>Indexar · ERP</a>}
              </div>
            </article>
          ))}
        </div>
      )}
      {faltamProdutos && (
        <div className="catalogo-paginacao" role="group" aria-label="Paginação do Catálogo">
          <span>Exibindo ${itens?.length ?? 0}${totalBanco !== null ? ` de ${totalBanco.toLocaleString("pt-BR")}` : ""} produtos retornados pela busca.</span>
          <button type="button" className="sec" disabled={carregando || pesquisaPendente} onClick={() => void carregar(proximoOffset)}>
            {carregando ? "Carregando…" : "Carregar mais 100"}
          </button>
        </div>
      )}
      {ficha && (
        <div className="catalogo-ficha-fundo" role="presentation">
          <section role="dialog" aria-modal="false" aria-labelledby="catalogo-ficha-titulo" className="catalogo-ficha">
            <div className="catalogo-ficha-topo"><span>FICHA ADMINISTRATIVA · ESPELHO BLING</span><button type="button" className="sec" onClick={() => setFichaId(null)} aria-label="Fechar ficha técnica"><Icone nome="fechar" tamanho={20}/></button></div>
            <h2 id="catalogo-ficha-titulo">{ficha.nome ?? "Produto sem nome"}</h2>
            <p className="catalogo-ficha-sku">SKU: <strong>{ficha.sku ?? "não cadastrado"}</strong> · {situacaoTexto(ficha.situacao)}</p>
            <dl className="catalogo-ficha-campos">
              <div><dt>Marca</dt><dd>{ficha.marca ?? "Pendente"}</dd></div>
              <div><dt>GTIN/EAN</dt><dd>{ficha.gtin ?? "Pendente"}</dd></div>
              <div><dt>Preço de venda espelhado</dt><dd>{brl(ficha.preco)}</dd></div>
              <div><dt>Estoque espelhado</dt><dd>{ficha.estoque ?? "—"}</dd></div>
              <div><dt>Categoria Bling</dt><dd>{categorias.get(ficha.categoria_bling_id ?? "") ?? "Sem categoria validada"}</dd></div>
              <div><dt>Taxonomia</dt><dd>{nomeNo(ficha.taxonomia_no_id)}</dd></div>
              <div><dt>Peso cadastrado</dt><dd>{ficha.peso_kg != null && ficha.peso_kg > 0 ? `${ficha.peso_kg.toLocaleString("pt-BR")} kg` : "Pendente"}</dd></div>
              <div><dt>Imagens registradas</dt><dd>{ficha.imagens}</dd></div>
            </dl>
            <div className="catalogo-ficha-tax">
              <strong>Posição na taxonomia</strong>
              <p className="catalogo-ficha-caminho">{loja.slug==="mobis"?<IconeMA id={iconeProduto(ficha)} tamanho={34} variante="aco"/>:<IconePeca nome={iconeDaCategoria(nos.get(ficha.taxonomia_no_id ?? "")?.slug, nos.get(ficha.taxonomia_no_id ?? "")?.nome)} tamanho={24}/>} <span>{nomeNo(ficha.taxonomia_no_id)}</span></p>
              <label>Propor outra posição
                <select value={noSugerido} onChange={(e) => setNoSugerido(e.target.value)}>
                  <option value="">Manter a atual</option>
                  {[...nos.values()].filter((n) => !n.pai_id).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((raiz) => (
                    <optgroup key={raiz.id} label={raiz.nome}>
                      {[...nos.values()].filter((n) => n.pai_id === raiz.id).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <small>Isto não grava nada: a posição escolhida vai no pedido ao Nano, que propõe com fonte e você aprova na fila.</small>
            </div>
            <GaleriaProduto key={ficha.id} loja={loja} produtoId={ficha.id} sku={ficha.sku} aoFechar={() => setFichaId(null)} />
            <div className="catalogo-ficha-pendencias">
              <strong>Campos faltando no espelho</strong>
              <p>{camposFaltando(ficha).length ? camposFaltando(ficha).join(" · ") : "Nenhuma das lacunas básicas detectadas. Aplicações e equivalências exigem comprovação independente."}</p>
            </div>
            <p className="catalogo-ficha-ressalva">As informações acima vêm do espelho interno; não provam compatibilidade com outros modelos, referências OEM ou procedência. Preço de custo, fornecedor e dados fiscais não são exibidos.</p>
            <div className="catalogo-ficha-correcao">
              <strong>Corrigir este produto com o Nano.IA</strong>
              <p>{pendenciasDaFicha(pedidoDaFicha(ficha)).length ? `${pendenciasDaFicha(pedidoDaFicha(ficha)).length} pendência(s) vão no pedido. O Nano pesquisa, propõe com fonte e data, e você aprova na fila; ele não grava no Bling.` : "Sem pendências básicas; você ainda pode pedir uma conferência."}</p>
              <label>O que você sabe sobre ele (opcional; entra como hipótese, sem fonte)
                <textarea value={obsFicha} maxLength={600} rows={2} onChange={(e) => setObsFicha(e.target.value)} placeholder="Ex.: acho que o fabricante é…" />
              </label>
              <button type="button" onClick={() => { pedirAoNanoNaConversa(montarPedidoCorrecao({ ...pedidoDaFicha(ficha, noSugerido), observacaoLojista: obsFicha })); setFichaId(null); }}><Icone nome="agentes" tamanho={18}/> Pedir correção ao Nano.IA</button>
            </div>
            <div className="catalogo-ficha-corrigir">
              <strong>Corrigir o cadastro agora (sem IA)</strong>
              <p>Preencha só o que você sabe e a fonte. Isto cria uma <b>proposta</b>: nada é gravado no Bling até você aprovar na fila.</p>
              <div className="catalogo-ficha-corrigir-campos">
                <label>Marca (fabricante real)<input value={form.marca} maxLength={80} onChange={(e) => setForm({ ...form, marca: e.target.value })} placeholder="Não use IMPORTADO ou NACIONAL" /></label>
                <label>GTIN/EAN<input value={form.gtin} inputMode="numeric" maxLength={14} onChange={(e) => setForm({ ...form, gtin: e.target.value })} /></label>
                <label>Peso líquido (kg)<input value={form.pesoKg} inputMode="decimal" maxLength={10} onChange={(e) => setForm({ ...form, pesoKg: e.target.value })} /></label>
                <label>Descrição curta (só texto)<textarea value={form.descricaoCurta} rows={3} maxLength={500} onChange={(e) => setForm({ ...form, descricaoCurta: e.target.value })} /></label>
                <label>Fonte (URL do fabricante ou documento) *<input value={form.fonte} maxLength={500} onChange={(e) => setForm({ ...form, fonte: e.target.value })} placeholder="https://…" /></label>
              </div>
              <button type="button" disabled={corrigindo} onClick={() => void criarPropostaCorrecao()}>{corrigindo ? "Criando…" : "Criar proposta de correção"}</button>
              {msgCorrecao && <p role="status" className={msgCorrecao.ok ? "correcao-ok" : "correcao-erro"}>{msgCorrecao.texto}{msgCorrecao.ok && <> <a href="#/fila" onClick={() => setFichaId(null)}>Abrir aprovações</a></>}</p>}
            </div>
            <div className="catalogo-ficha-links">
              <a href={"#/studio?produto="+encodeURIComponent(ficha.id)} onClick={()=>setFichaId(null)}>
                <Icone nome="imagem" tamanho={18}/> Abrir no Studio do Nano</a>
              {ficha.publicado && ficha.sku && <a
                href={`#/p/${encodeURIComponent(loja.slug)}/${encodeURIComponent(ficha.sku)}`}
                onClick={()=>setFichaId(null)}>Ver página do produto no site</a>}
              <a href="#/assistente" onClick={() => setFichaId(null)}><Icone nome="agentes" tamanho={18}/> Consultar Nano.IA</a><a href="#/fila" onClick={() => setFichaId(null)}>Abrir aprovações</a></div>
          </section>
        </div>
      )}
    </div>
  );
}
