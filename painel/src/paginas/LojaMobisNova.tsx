import { useEffect, useMemo, useState, type CSSProperties, type FormEvent, type ReactNode, type MouseEvent } from "react";
import { CascataCategoriasMobis, type RamoCategoriaMobis } from "../componentes/CascataCategoriasMobis.tsx";
import { ControleMA } from "../componentes/ControleMA.tsx";
import { IconeMA } from "../componentes/IconeMA.tsx";
import { FichaRetratilMobis } from "../componentes/FichaRetratilMobis.tsx";
import { MONTADORAS_MOBIS, modelosAprovadosDaMontadora } from "../lib/blocosCatalogoMobis.ts";
import { EmpresaMobis } from "../componentes/EmpresaMobis.tsx";
import { SUPABASE_URL, SUPABASE_CHAVE_PUBLICAVEL } from "../config.ts";
import { RodapeMobisEnxuto } from "../componentes/RodapeMobisEnxuto.tsx";
import type { PoliticasLojaPublicas } from "../componentes/RodapeLoja.tsx";
import { linkWhatsAppPublico } from "../lib/publicoLoja.ts";
import { GruposMontadorasMobis } from "../componentes/GruposMontadorasMobis.tsx";
import { LogoMontadoraMobis } from "../componentes/LogoMontadoraMobis.tsx";
import { GlassyCarouselMobisV3 } from "../componentes/GlassyCarouselMobisV3.tsx";
import {CabecalhoMobisV3,DepartamentosMobisV3,AplicacoesMobisV3,SETORES_MOBIS_V3,SETORES_SHOWROOM_MOBIS} from "../componentes/LojaMobisInstitucionalV3.tsx";
import {intervaloPublico,ordemPublica,modeloVisualDaOrdem,showroomDaOrdem,ordemExibicaoMobis,tipografiaPublica,MODELOS_VISUAIS_MOBIS,type BlocoComercial} from "../lib/layoutMobis.ts";
import {paletaPublicada,variaveisPaletaMobis} from "../lib/paletaMobis.ts";
import fotoHR from "../assets/veiculos-mobis/hyundai-hr.webp";
import fotoBongo from "../assets/veiculos-mobis/kia-bongo-k2500.webp";
import fotoL200 from "../assets/veiculos-mobis/mitsubishi-l200.webp";
import logoMobis from "../assets/marcas/mobis-logo-oficial-2027.png";
import "./loja-mobis-nova.css";
import "./loja-mobis-branco.css";
import "./loja-mobis-clara.css";
import "./mobis-paleta-dinamica.css";
import "./mobis-premium-v3.css";
import "./mobis-ma-identidade.css";
import "./peliculas-mobis.css";
import "./mobis-vitrine-completa-v3.css";
import "./mobis-v3-limpo.css";
import "./mobis-tres-modelos.css";
import "./mobis-02-entrega-real.css";
import "../ma-display-prismatic.css";
import "./mobis-hmi.css";
import "./mobis-comercial-cascata.css";
import "./mobis-reforma-publica.css";
import "./mobis-showroom-premium.css";

/** Vitrine Mobis aprovada: exclusiva da loja pública, sem controles Conecta.IA.
 * Todo dado comercial e aplicação vem da Edge Function loja-publica, que filtra
 * publicado=true e aprovação. Nada é inferido de snapshots do Bling.
 */
type Produto = {sku:string;nome:string;preco:number|null;marca:string|null;descricao:string|null;imagem:string|null;whatsapp:string|null;em_estoque:boolean|null;atualizado_em:string|null;consulta_previa?:boolean;categoria?:string|null;referencias_aprovadas?:{tipo:string;valor:string}[]};
type Veiculo = {modelo:string;motor:string|null;de:number|null;ate:number|null};
type Banner = {sku:string;nome:string;preco:number|null;chamada:string|null;flash:boolean;whatsapp:string|null;imagem?:string|null;fim?:string|null};
import { modeloDoAtalho, paginasDaSelecao, rotuloAplicacao } from "../lib/vitrineAplicacoes.ts";
type PaginaAplicacao = {slug:string;titulo:string;modelo:string;status:string;indexavel:boolean;motorizacao?:string|null;ano_inicial?:number|null;ano_final?:number|null};
type Resposta = {
  paginas_aplicacao?:Record<string,PaginaAplicacao[]>;
  loja:{nome:string;slug:string;ambiente?:"teste"|"producao";whatsapp?:string|null;venda_habilitada?:boolean};
  produtos:Produto[];banners?:Banner[];veiculos:Veiculo[];
  categorias:{nome:string;slug:string;total:number}[];
  categorias_cascata?:RamoCategoriaMobis[];
  politicas?:PoliticasLojaPublicas|null;
  total:number;pagina:number;por_pagina:number;
  layout?:{blocos:string[];intervalo_segundos:number;tipografia?:string};
  paleta?:unknown;
  marcas_publicas?:string[];
  logos_montadoras?:Record<string,string>
};
type Filtros={q:string;modelo:string;motor:string;ano:string;categoria:string;pagina:number};
const VAZIO:Filtros={q:"",modelo:"",motor:"",ano:"",categoria:"",pagina:1};
/** Atalhos por veículo. Cada modelo usa a imagem do veículo correto, enviada pelo proprietário;
 * a imagem identifica o modelo, não o ano, a versão nem a aplicação. Modelo sem imagem própria
 * não entra aqui (fica em "Outros modelos"): nunca repetir a imagem de um veículo em outro. */
const VEICULOS=[
  {nome:"Hyundai HR",valor:"HR",foto:fotoHR},
  {nome:"Kia Bongo K2500",valor:"Bongo",foto:fotoBongo},
  {nome:"Mitsubishi L200",valor:"L200",foto:fotoL200},
];
const brl=(n:number)=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const para=(id:string)=>{const alvo=document.getElementById(id);const gaveta=alvo?.closest<HTMLDetailsElement>("details.ma-gaveta-veiculo, details.ma-preset-campanhas");if(gaveta)gaveta.open=true;alvo?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});};
/** Links por veículo somente para aplicações tecnicamente aprovadas. */
const aplicacoesPublicas = (paginas: PaginaAplicacao[] | undefined) =>
  (paginas ?? []).filter(p => p.status === "aprovado" && p.indexavel === true && /^[a-z0-9-]{4,110}$/.test(p.slug));

export function LojaMobisNova({slug,contexto}:{slug:string;contexto?:{tipo:"veiculo"|"sistema"|"empresa";valor:string}}) {
  const [gavetaAberta,setGavetaAberta]=useState(()=>!window.matchMedia("(max-width: 1000px)").matches);
  useEffect(()=>{
    document.body.classList.add("mobis-loja-ativa");
    const media=window.matchMedia("(max-width: 1000px)");
    const ajustar=()=>setGavetaAberta(!media.matches);
    media.addEventListener("change",ajustar);
    return ()=>{document.body.classList.remove("mobis-loja-ativa");media.removeEventListener("change",ajustar);};
  },[]);
  const [gavetaShowroomAberta,setGavetaShowroomAberta]=useState(false);
  const [skuAberto,setSkuAberto]=useState<string|null>(null);
  const [marcaSelecionada,setMarcaSelecionada]=useState("");
  const [montadoraSelecionada,setMontadoraSelecionada]=useState("");
  const [dados,setDados]=useState<Resposta|null>(null);
  const [estado,setEstado]=useState<"carregando"|"ok"|"erro"|"limite"|"naoachada">("carregando");
  const [f,setF]=useState<Filtros>(()=>contexto?.tipo==="veiculo"?{...VAZIO,modelo:contexto.valor}:contexto?.tipo==="sistema"?{...VAZIO,categoria:contexto.valor}:VAZIO);
  const [busca,setBusca]=useState("");
  const [modelo,setModelo]=useState(contexto?.tipo==="veiculo"?contexto.valor:"");
  const [motor,setMotor]=useState("");
  const [ano,setAno]=useState("");
  const [categoria,setCategoria]=useState(contexto?.tipo==="sistema"?contexto.valor:"");
  const [tentativa,setTentativa]=useState(0);
  const [abaBusca,setAbaBusca]=useState<"descricao"|"referencia">("descricao");
  const [departamentoAtivo,setDepartamentoAtivo]=useState<string|null>(null);
  const [departamentoPendente,setDepartamentoPendente]=useState<{chave:string;nome:string}|null>(null);
  useEffect(()=>{
    // A consulta pública pode levar alguns segundos. Uma falha transitória de rede
    // ou HTTP 5xx recebe UMA nova tentativa, sem ocultar regras do servidor.
    // Nunca repetir automaticamente 404/429/413 nem alterar o modo de publicação.
    let ativo=true;
    let tentativaAtiva:AbortController|undefined;
    setDados(null);setEstado("carregando");
    void (async()=>{
      for(let numero=0;numero<2 && ativo;numero++){
        const cancelar=new AbortController();
        tentativaAtiva=cancelar;
        const limite=window.setTimeout(()=>cancelar.abort(),18000);
        try{
          const resposta=await fetch(SUPABASE_URL+"/functions/v1/loja-publica",{
            method:"POST",signal:cancelar.signal,
            headers:{"content-type":"application/json",apikey:SUPABASE_CHAVE_PUBLICAVEL},
            body:JSON.stringify({slug,q:f.q||undefined,referencia_exata:abaBusca==="referencia" && !!f.q,
              modelo:f.modelo||undefined,motor:f.motor||undefined,ano:f.ano?Number(f.ano):undefined,
              categoria:f.categoria||undefined,marca:marcaSelecionada||undefined,pagina:f.pagina})
          });
          if(!ativo)return;
          if(resposta.status===404){setEstado("naoachada");return;}
          if(resposta.status===429||resposta.status===413){setEstado("limite");return;}
          if(!resposta.ok){
            if(numero===0 && resposta.status>=500 && resposta.status<=599)continue;
            setEstado("erro");return;
          }
          const j=await resposta.json() as Resposta;
          if(!ativo)return;
          if(j?.loja?.slug!=="mobis"||!Array.isArray(j.produtos)){
            setEstado("erro");return;
          }
          setDados(j);setEstado("ok");return;
        }catch{
          if(!ativo)return;
          if(numero===1){setEstado("erro");return;}
        }finally{
          window.clearTimeout(limite);
          tentativaAtiva=undefined;
        }
      }
    })();
    return()=>{ativo=false;tentativaAtiva?.abort()};
  },[slug,f,abaBusca,tentativa,marcaSelecionada]);
  useEffect(()=>{
    if(!dados)return;
    document.title="MOBIS AUTOPEÇAS | Picapes, vans e utilitários";
    let tag=document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const anterior=tag?.content??null,criada=!tag;
    if(!tag){tag=document.createElement("meta");tag.name="robots";document.head.appendChild(tag);}
    tag.content=dados.loja.ambiente==="teste"?"noindex,nofollow":(anterior??"index,follow");
    return()=>{if(criada)tag?.remove();else if(tag&&anterior!==null)tag.content=anterior;};
  },[dados?.loja.ambiente]);
  const banners=dados?.banners??[];
  const opcoes=useMemo(()=>[...new Set((dados?.veiculos??[]).map(x=>x.modelo))].sort(),[dados?.veiculos]);
  const motores=useMemo(()=>[...new Set((dados?.veiculos??[]).filter(x=>!modelo||x.modelo===modelo)
    .map(x=>x.motor).filter((x):x is string=>!!x))].sort(),[dados?.veiculos,modelo]);
  useEffect(()=>{
    const t=busca.trim();
    if(t.length<3&&!(t.length===0&&f.q))return;
    const id=window.setTimeout(()=>setF(a=>a.q===t?a:{...a,q:t,pagina:1}),600);
    return()=>window.clearTimeout(id);
  },[busca]);
  function aplicar(e?:FormEvent){
    e?.preventDefault();
    setF({q:busca.trim(),modelo,motor,ano,categoria,pagina:1});
    para("m2-catalogo");
  }
  function consultarLinha(nome:string){
    // Sem bloco de atendimento duplicado: consulta contextual abre diretamente o canal oficial.
    const url=linkWhatsAppPublico(dados?.loja.whatsapp,
      "Olá! Vim pela loja Mobis para consultar peças da linha/sistema "+nome.slice(0,100)+
      ". Pode confirmar aplicação, preço e disponibilidade?");
    if(url)window.open(url,"_blank","noopener,noreferrer");
    else window.location.hash="#/loja/mobis/empresa";
  }
  /** Departamento sem catálogo publicado continua sendo um filtro — jamais um atalho ao WhatsApp. */
  function selecionarDepartamento(chave:string,nome:string){
    const setor=[...SETORES_SHOWROOM_MOBIS,...SETORES_MOBIS_V3].find(s=>s.chave===chave);
    if(!setor)return;
    const categorias=dados?.categorias??[];
    const normalizar=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const no=categorias.find(c=>normalizar(c.slug)===chave)
      ??categorias.find(c=>setor.termos.test(c.nome)||setor.termos.test(c.slug));
    const categoriaEscolhida=no?.slug??chave;
    setDepartamentoAtivo(chave);
    setDepartamentoPendente(no?null:{chave,nome});
    setCategoria(categoriaEscolhida);
    setF({...f,q:busca.trim(),modelo,motor,ano,categoria:categoriaEscolhida,pagina:1});
    window.requestAnimationFrame(()=>para(showroom||lateralPreset?"m2-catalogo":"ms-aplicacoes"));
  }
  const whatsapp=linkWhatsAppPublico(dados?.loja.whatsapp,
    "Olá! Vim pelo site da MOBIS AUTOPEÇAS e gostaria de consultar uma peça. Pode confirmar aplicação, preço e disponibilidade?");
  const irVitrine=(id:string)=>contexto?.tipo==="empresa"?(window.location.hash="#/loja/mobis"):para(id);
  const paginas=Math.max(1,Math.ceil((dados?.total??0)/(dados?.por_pagina||24)));

  // A ordem só vem de layout PUBLICADO pela rotina existente do Conecta.IA.
  // Na ausência de versão publicada, a ordem padrão corresponde ao Modelo 02 (Técnico).
  const ordemVitrine=ordemPublica(dados?.layout?.blocos);
  const modeloVisual=modeloVisualDaOrdem(ordemVitrine);
  const showroom=showroomDaOrdem(dados?.layout?.blocos)&&contexto?.tipo!=="empresa";
  const ordemExibida=ordemExibicaoMobis(dados?.layout?.blocos);
  const preset=MODELOS_VISUAIS_MOBIS.find(m=>m.blocos.join("|")===ordemVitrine.join("|"))?.id;
  const lateralPreset=preset==="oficial"||preset==="impacto"||preset==="hmi";
  const hmi = modeloVisual === "tecnico" || modeloVisual === "hmi";
  const coresPublicas=paletaPublicada(dados?.paleta);
  // V3 visual somente quando a paleta oficial foi aprovada/publicada pela rotina da loja.
  // A logo e o favicon V3 já são os arquivos originais; cores antigas publicadas não são sobrepostas.
  const v3Publicada=!!coresPublicas &&
    coresPublicas.cor_fundo==="#eaf2f6" &&
    coresPublicas.cor_botao==="#e2181a" &&
    coresPublicas.cor_acento==="#e2181a";
  const marcasVisiveis=[...new Set((dados?.marcas_publicas??[]).filter(m=>typeof m==="string"&&!!m.trim()))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  const marcaAtiva=marcaSelecionada;
  const produtosVisiveis=(dados?.produtos??[]).filter(p=>!marcaAtiva||p.marca===marcaAtiva);
  const montadorasVisiveis=MONTADORAS_MOBIS.map(m=>({nome:m.nome,modelos:modelosAprovadosDaMontadora(m.nome,opcoes)})).filter(m=>m.modelos.length>0);
  const linhasMontadora=montadorasVisiveis.find(m=>m.nome===montadoraSelecionada)?.modelos??[];
  const escolherLinha=(v:string)=>{setModelo(v);setMotor("");setF(a=>({...a,modelo:v,motor:"",pagina:1}));para("m2-catalogo");};
  const escolherMarca=(m:string)=>{setMarcaSelecionada(m);setF(a=>({...a,pagina:1}));para("m2-catalogo");};
  const barraMarcas=<section className="ma-showroom-marcas" id={showroom||lateralPreset?"m2-montadoras":"ma-marcas-publicas"} aria-label="Montadoras e fabricantes">
    {montadorasVisiveis.length>0&&<div><h2>Montadoras</h2><div className="ma-showroom-logos">{montadorasVisiveis.map(m=><button type="button" key={m.nome} aria-pressed={montadoraSelecionada===m.nome} onClick={()=>{setMontadoraSelecionada(m.nome);if(m.modelos.length===1)escolherLinha(m.modelos[0]);}}><LogoMontadoraMobis marca={m.nome} logos={dados?.logos_montadoras}/></button>)}</div></div>}
    {linhasMontadora.length>1&&<div className="ma-showroom-linhas"><h3>Escolha o veículo</h3>{linhasMontadora.map(v=><button key={v} type="button" onClick={()=>escolherLinha(v)}>{v}</button>)}</div>}
    {marcasVisiveis.length>0&&<div><h2>Fabricantes de autopeças</h2><div className="ma-showroom-logos"><button type="button" aria-pressed={!marcaAtiva} onClick={()=>escolherMarca("")}>Todas</button>{marcasVisiveis.map(m=><button key={m} type="button" aria-pressed={marcaAtiva===m} onClick={()=>escolherMarca(m)}>{m}</button>)}</div><small>Marcas disponíveis no catálogo público.</small></div>}
  </section>;
  const abrirFicha=(e:MouseEvent,sku:string)=>{e.preventDefault();setSkuAberto(sku);};
  const blocosSite:Record<BlocoComercial,ReactNode>={
    banner: <div data-bloco="banner"><GlassyCarouselMobisV3
      banners={banners} veiculos={VEICULOS} paginasPorSku={dados?.paginas_aplicacao??{}} logosMontadoras={dados?.logos_montadoras}
      intervalo={intervaloPublico(dados?.layout?.intervalo_segundos)}/></div>,
    catalogo: <>
      <section className="m2-wrap m2-secao m2-catalogo" data-bloco="produtos" id="m2-catalogo" aria-live="polite">
        <div className="m2-cab-secao"><div><span className="m2-kicker">PEÇAS E COMPONENTES</span><h2>{preset==="impacto"||preset==="hmi"?[dados?.categorias.find(c=>c.slug===f.categoria)?.nome,f.modelo,f.motor].filter(Boolean).join(" · ")||(preset==="impacto"?"Catálogo técnico por veículo":"Peças e componentes"):modeloVisual==="tecnico"?"Destaques da loja":"Produtos no catálogo"}</h2><small>{estado==="carregando"?"Consultando…":estado==="ok"?(dados?.total??0)>0?String(dados?.total??0)+" produtos para consulta":"Novos itens em preparação":""}</small></div></div>
        {(f.q||f.modelo||f.motor||f.ano||f.categoria||marcaAtiva)&&<p className="m2-busca-selecionada">Busca selecionada: {[marcaAtiva,f.q,f.modelo,f.motor,f.ano,dados?.categorias.find(c=>c.slug===f.categoria)?.nome??f.categoria].filter(Boolean).join(" · ")}</p>}
        {estado==="carregando"&&<div className="m2-vazio">Consultando catálogo público autorizado…</div>}
        {(estado==="erro"||estado==="limite")&&<div className="m2-vazio"><strong>Não foi possível carregar o catálogo.</strong><p>{estado==="limite"?"Limite de consultas atingido.":"Tente novamente."}</p><button onClick={()=>setTentativa(x=>x+1)}><ControleMA nome="atualizar"/> Tentar novamente</button></div>}
        {estado==="naoachada"&&<div className="m2-vazio">Loja não encontrada.</div>}
        {estado==="ok"&&dados?.produtos.length===0&&<p className="m2-catalogo-discreto" role="status">
          {(!!marcaAtiva||Object.entries(f).some(([k,v])=>k!=="pagina"&&Boolean(v)))
            ?"Ainda não há peças liberadas para esses filtros."
            :"Itens em organização por aplicação aprovada."}
        </p>}
        {dados&&produtosVisiveis.length>0&&<div className="m2-produto-grade">{produtosVisiveis.map(p=>{const fichas=paginasDaSelecao(aplicacoesPublicas(dados.paginas_aplicacao?.[p.sku]),f);const href=fichas.length===1?"#/a/"+fichas[0].slug:"#/p/mobis/"+encodeURIComponent(p.sku);return <article key={p.sku} data-sku-fisico={p.sku} className="m2-produto">
          <div className="m2-foto-produto">
            <a href={href} onClick={e=>abrirFicha(e,p.sku)} onAuxClick={e=>e.preventDefault()} aria-label={fichas.length===1?"Abrir ficha de "+rotuloAplicacao(fichas[0]):"Abrir ficha do produto "+p.sku} className="m2-foto-link">
              {p.imagem?<img src={p.imagem} alt={"Foto real aprovada da peça física "+p.sku} loading="lazy"/>:
                <span className="m2-sem-foto-real" role="status">Foto real da peça em preparação<small>SKU {p.sku}</small></span>}
            </a>
            <span className="pelicula pelicula-glass" aria-hidden="true"/>
          </div>
          <div className="ma-produto-resumo"><small><span className="m2-sku-tecnico">SKU {p.sku}</span>{p.marca?" · "+p.marca:""}</small>
            {p.referencias_aprovadas?.length ? <div className="m2-ref-aprovadas" aria-label={"Referências aprovadas do SKU "+p.sku}>
              {p.referencias_aprovadas.slice(0,1).map((r,i)=><span key={r.tipo+":"+r.valor+":"+i}>
                <b>{r.tipo==="fabricante"?"FABRICANTE":r.tipo==="oem"?"OEM":r.tipo.toUpperCase()}</b> {r.valor}
              </span>)}{p.referencias_aprovadas.length>1&&<button type="button" className="ma-ref-mais" onClick={()=>setSkuAberto(p.sku)}>+{p.referencias_aprovadas.length-1} referências</button>}
            </div>:null}<h3><button type="button" className="ma-ficha-titulo-link" title={fichas.length===1?fichas[0].titulo:p.nome} onClick={()=>setSkuAberto(p.sku)}>{fichas.length===1?fichas[0].titulo:p.nome}</button></h3>
            {fichas.length
              ? <div className="ma-resumo-aplicacoes">
                  <p>Aplicações aprovadas: {fichas.length}</p>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    {fichas.slice(0,1).map(ap=>
                      <a key={ap.slug} href={"#/a/"+ap.slug} onClick={e=>abrirFicha(e,p.sku)} onAuxClick={e=>e.preventDefault()}
                        style={{display:"inline-block",padding:"8px 11px",border:"1px solid #E2181A",borderRadius:6,color:"#b50009",fontWeight:700,fontSize:13,textDecoration:"none"}}>
                        {rotuloAplicacao(ap)} · ver ficha ↗
                      </a>)}
                  </div>
                </div>
              : null}
            <strong>Preço sob consulta</strong>
            <p className="ma-resumo-nota">{f.modelo&&!fichas.length?"Aplicação a confirmar.":"Confirme a disponibilidade."}</p>
            <div className="ma-produto-acoes">{p.whatsapp&&<a href={p.whatsapp} target="_blank" rel="noopener noreferrer">Consultar no WhatsApp ↗</a>}
              <button type="button" className="ma-ficha-abrir" onClick={()=>setSkuAberto(p.sku)}>Ver detalhes da peça</button>
            </div>
          </div>
        </article>})}</div>}
        {dados&&paginas>1&&<nav className="m2-paginas" aria-label="Páginas de produtos"><button disabled={f.pagina<=1} onClick={()=>setF({...f,pagina:f.pagina-1})}><ControleMA nome="seta-esquerda"/> Anterior</button><span>{f.pagina} / {paginas}</span><button disabled={f.pagina>=paginas} onClick={()=>setF({...f,pagina:f.pagina+1})}>Próxima <ControleMA nome="seta-direita"/></button></nav>}
      </section>
    </>,
    montadoras: showroom||lateralPreset?barraMarcas:<section className="m2-wrap m2-modulo-montadoras" id="m2-montadoras" aria-label="Montadoras e modelos de veículos">
      {barraMarcas}{hmi&&<GruposMontadorasMobis logos={dados?.logos_montadoras}/>}
      <div className="m2-modulo-titulo"><span>CATÁLOGO POR VEÍCULO</span><h2>Linhas de veículos</h2>
        <p>Escolha a linha para buscar produtos. A foto identifica o modelo, não comprova compatibilidade.</p></div>
      <div className="m2-modulo-veiculos">
        {VEICULOS.map(v=><a key={v.valor} href={"#/loja/mobis/veiculo/"+encodeURIComponent(modeloDoAtalho(v.valor,opcoes))} aria-label={"Buscar peças da linha "+v.nome}>
          <img src={v.foto} alt={"Imagem de referência de "+v.nome} width={480} height={360} loading="lazy"/>
          <strong>{v.nome}</strong><LogoMontadoraMobis modelo={v.nome} logos={dados?.logos_montadoras}/><small>Ver linha e consultar aplicação →</small>
        </a>)}
      </div>
    </section>,
    taxonomia: showroom?<section className="ma-showroom-sistemas" aria-label="Sistemas automotivos"><h2>Sistemas automotivos</h2><DepartamentosMobisV3 showroom categorias={dados?.categorias??[]} selecionarDepartamento={selecionarDepartamento} departamentoAtivo={departamentoAtivo??undefined}/></section>:modeloVisual==="hmi"&&hmi?<section className="ma-hmi-categorias" aria-label="Categorias principais"><h2>Categorias principais</h2><DepartamentosMobisV3 categorias={dados?.categorias??[]} selecionarDepartamento={selecionarDepartamento} departamentoAtivo={departamentoAtivo??undefined}/></section>:modeloVisual==="tecnico"?null:<section className="m2-wrap m2-modulo-sistemas" id="m2-sistemas" aria-label="Sistemas de peças">
      <div className="m2-modulo-titulo"><span>SELEÇÃO POR SISTEMA</span><h2>Escolha o sistema do veículo</h2>
        <p>Navegue pelas categorias técnicas sem duplicar produtos ou estoque.</p></div>
      <div className="m2-modulo-sistemas-grid">{SETORES_MOBIS_V3.map(s=><button key={s.chave} type="button"
        aria-pressed={departamentoAtivo===s.chave} onClick={()=>selecionarDepartamento(s.chave,s.nome)}
        aria-label={"Filtrar peças de "+s.nome}>
        <span className="ms-dep-icone"><IconeMA id={s.maId} apresentacao="realista" variante="grafite" titulo={s.nome} tamanho={54}/></span>
        <span>{s.nome}</span>
        <span className="pelicula pelicula-brush" aria-hidden="true"/>
      </button>)}</div>
    </section>,
    empresa: <section className="m2-wrap m2-modulo-empresa" aria-label="Informações da Mobis Autopeças">
      <img src={logoMobis} alt="MOBIS AUTOPEÇAS" width={260} height={87} loading="lazy"/>
      <div><h2>Peças para picapes, vans e utilitários diesel</h2>
        <p>Atendimento técnico para identificar a peça correta. Aplicações, códigos e disponibilidade devem ser confirmados antes da compra.</p>
        <a href="#/loja/mobis/empresa">Conheça a Mobis e nossos canais →</a></div>
    </section>,
  };
  const filtrosVeiculo=<AplicacoesMobisV3 categorias={dados?.categorias??[]} opcoes={opcoes} motores={motores}
    f={{modelo,motor,ano,categoria}} onModelo={v=>{setModelo(v);setMotor("");}} onMotor={setMotor}
    onAno={setAno} onCategoria={setCategoria} onAplicar={aplicar}
    departamentoPendente={departamentoPendente}
    onLimpar={()=>{setF(VAZIO);setBusca("");setModelo("");setMotor("");setAno("");setCategoria("");setAbaBusca("descricao");setDepartamentoAtivo(null);setDepartamentoPendente(null);setMarcaSelecionada("");setMontadoraSelecionada("");}}/>;
  const tecnicoNaVitrine=modeloVisual==="tecnico"&&!showroom&&contexto?.tipo!=="empresa";
  const cascata=<>{(dados?.categorias_cascata??[]).length>0&&<details className="ma-comercial-subcategorias" open>
    <summary>Categorias e subcategorias</summary><CascataCategoriasMobis ramos={dados?.categorias_cascata??[]} ativo={f.categoria} onEscolher={slug=>{setCategoria(slug);setDepartamentoAtivo(null);setDepartamentoPendente(null);setF(a=>({...a,categoria:slug,pagina:1}));para("m2-catalogo")}}/>
  </details>}</>;
  const gaveta=<details className="ma-gaveta-veiculo ma-showroom-filtros" open={showroom?gavetaShowroomAberta:gavetaAberta} onToggle={e=>showroom?setGavetaShowroomAberta(e.currentTarget.open):setGavetaAberta(e.currentTarget.open)}><summary>Filtrar por veículo e sistema</summary>{filtrosVeiculo}</details>;
  const sistemasLaterais=<section className="ma-hmi-categorias" aria-label="Sistemas e componentes"><h2>Sistemas e componentes</h2><DepartamentosMobisV3 showroom categorias={dados?.categorias??[]} selecionarDepartamento={selecionarDepartamento} departamentoAtivo={departamentoAtivo??undefined}/>{cascata}</section>;
  const arvoreVeiculos=<section className="ma-arvore-veiculos" aria-label="Catálogo por veículo"><h2>Catálogo por veículo</h2>
    {montadorasVisiveis.length===0?<p>Aplicações em organização.</p>:montadorasVisiveis.map((m,i)=><details key={m.nome} open={i===0||m.modelos.includes(f.modelo)}><summary>{m.nome}</summary>{m.modelos.map((v,j)=><details key={v} open={v===f.modelo||(!f.modelo&&i===0&&j===0)}><summary>{v}</summary><button type="button" onClick={()=>escolherLinha(v)}>Todas as motorizações</button>{[...new Set((dados?.veiculos??[]).filter(a=>a.modelo===v).map(a=>a.motor).filter((x):x is string=>!!x))].map(motor=> <button key={motor} type="button" onClick={()=>{setModelo(v);setMotor(motor);setF(a=>({...a,modelo:v,motor,pagina:1}));para("m2-catalogo");}}>{motor}</button>)}</details>)}</details>)}
  </section>;
  return <div className="mobis-v2 m4" id="m2-topo" data-mobis-layout="aprovado-v2" data-mobis-tipografia={tipografiaPublica(dados?.layout?.tipografia)} data-mobis-modelo={modeloVisual} data-ma-showroom={showroom?"premium":undefined} data-ma-preset={preset} data-ma-hmi={hmi?"ativo":undefined} data-ma-comercial={tecnicoNaVitrine?"cascata":undefined} data-mobis-site="v3" data-layout-versionado="true" data-mobis-palette="branco-gelo" data-mobis-visual="claro-v4" data-paleta-publicada={coresPublicas?"sim":"nao"} data-mobis-v3-publicada={v3Publicada?"sim":"nao"} style={coresPublicas?variaveisPaletaMobis(coresPublicas) as CSSProperties:undefined}>
    <CabecalhoMobisV3
       busca={busca} onBusca={setBusca} onEnviar={aplicar} whatsapp={whatsapp} exata={abaBusca==="referencia"} onExata={v=>setAbaBusca(v?"referencia":"descricao")}
       ir={irVitrine} categorias={dados?.categorias??[]} selecionarDepartamento={selecionarDepartamento}
       departamentoAtivo={departamentoAtivo??undefined} bannersPresentes={banners.length>0} buscaNaVitrine={tecnicoNaVitrine||hmi||lateralPreset} hmi={hmi}/>
    <main>
      {contexto?.tipo==="empresa" ? <EmpresaMobis whatsapp={whatsapp} politicas={dados?.politicas}/> : <>
       {showroom?<div className="ma-showroom-principal">
         {ordemExibida.map(id=><div key={id} className="m2-bloco-modular" data-modulo={id}>{id==="catalogo"?<>{gaveta}{cascata}{blocosSite[id]}</>:blocosSite[id]}</div>)}
       </div>:lateralPreset?<div className="ma-preset-grade" data-preset={preset}>
         {preset==="hmi"&&<div className="m2-bloco-modular ma-preset-marcas-topo" data-modulo="montadoras">{barraMarcas}</div>}
         <nav className="ma-preset-atalhos" aria-label="Atalhos para filtros"><button type="button" onClick={()=>para("ms-aplicacoes")}>Filtrar por veículo</button><button type="button" onClick={()=>para("ms-departamentos")}>Sistemas</button></nav>
         <aside className="ma-preset-lateral" aria-label="Navegação lateral do catálogo">
           {preset==="impacto"&&arvoreVeiculos}
           {preset==="oficial"&&gaveta}
           <div className="m2-bloco-modular" data-modulo="taxonomia">{sistemasLaterais}</div>
           {preset!=="oficial"&&gaveta}
         </aside>
         <div className="ma-preset-centro">
           {preset!=="hmi"&&<div className="m2-bloco-modular" data-modulo="montadoras">{barraMarcas}</div>}
           {preset==="oficial"&&<div className="m2-bloco-modular" data-modulo="banner">{blocosSite.banner}</div>}
           <div className="m2-bloco-modular" data-modulo="catalogo">{blocosSite.catalogo}</div>
           {preset!=="oficial"&&<details className="ma-preset-campanhas"><summary>Destaques por linha de veículo</summary><div className="m2-bloco-modular" data-modulo="banner">{blocosSite.banner}</div></details>}
         </div>
         <div className="m2-bloco-modular ma-preset-empresa" data-modulo="empresa">{blocosSite.empresa}</div>
       </div>:tecnicoNaVitrine?<div className="ma-loja-comercial">
         <nav className="ma-comercial-atalhos-mobile" aria-label="Atalhos do catálogo no celular">
           <button type="button" onClick={()=>para("m2-destaques")}><ControleMA nome="imagem"/> Ver destaques</button>
           <button type="button" onClick={()=>para("m2-catalogo")}><ControleMA nome="catalogo"/> Ver produtos</button>
         </nav>
         <div className="ma-comercial-grade">
           <aside className="ma-comercial-lateral" aria-label="Navegação lateral do catálogo">
             <section className="ma-hmi-categorias"><h2>Departamentos</h2><DepartamentosMobisV3 categorias={dados?.categorias??[]} selecionarDepartamento={selecionarDepartamento} departamentoAtivo={departamentoAtivo??undefined}/></section>
             {(dados?.categorias_cascata??[]).length>0&&<details className="ma-comercial-subcategorias" open><summary>Categorias e subcategorias</summary>
               <CascataCategoriasMobis ramos={dados?.categorias_cascata??[]} ativo={f.categoria} onEscolher={slug=>{setCategoria(slug);setDepartamentoAtivo(null);setDepartamentoPendente(null);setF(a=>({...a,categoria:slug,pagina:1}));para("m2-catalogo")}}/>
             </details>}
             <details className="ma-gaveta-veiculo" open={gavetaAberta} onToggle={e=>setGavetaAberta(e.currentTarget.open)}><summary>Filtrar por veículo (Montadora · Modelo · Motor · Ano)</summary>{filtrosVeiculo}</details>
           </aside>
           <div className="ma-comercial-centro">
             {ordemVitrine.map(id=><div key={id} className="m2-bloco-modular" data-modulo={id}>{blocosSite[id]}</div>)}
           </div>
         </div>
       </div>:<>
       {modeloVisual!=="tecnico"&&!hmi&&filtrosVeiculo}
       {ordemVitrine.map(id=><div key={id} className="m2-bloco-modular" data-modulo={id}>{id==="banner"&&hmi?<div className="ma-hmi-console">{blocosSite[id]}<aside className="ma-hmi-buscas" aria-label="Busca rápida e por aplicação">{filtrosVeiculo}</aside></div>:blocosSite[id]}</div>)}
       </>}
      </>}
    </main>
    {skuAberto&&<FichaRetratilMobis key={skuAberto} slug={slug} sku={skuAberto} fechar={()=>setSkuAberto(null)}/>}
    <RodapeMobisEnxuto nome={dados?.loja.nome??"Mobis Autopeças"} whatsapp={dados?.loja.whatsapp} politicas={dados?.politicas}/>
  </div>;
}
