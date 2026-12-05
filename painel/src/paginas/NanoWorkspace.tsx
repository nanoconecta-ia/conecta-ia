import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { BLOCOS, VERSAO_MATRIZ, validarMapa, type Raiz } from "../../../supabase/functions/_shared/nano_lifecycle/matriz_mestra.ts";
import { IconeMA } from "../componentes/IconeMA.tsx";
import { iconeDaRaiz } from "../lib/maIcones.ts";
import type { Loja } from "../lib/dados.ts";
import type { Item } from "../lib/comandosNL.ts";
import { useWorkspaceDados } from "../lib/workspaceDados.ts";
import { supabase } from "../supabase.ts";
import { SUPABASE_URL, SUPABASE_CHAVE_PUBLICAVEL } from "../config.ts";
import { Assistente } from "./Assistente.tsx";
import { AtivoAprovado } from "../componentes/AtivoAprovado.tsx";
import { Icone } from "../componentes/Icone.tsx";
import "./nano-workspace-unificado.css";

const ABAS=[['graficos','grafico','Gráficos'],['tabela','catalogo','Tabelas'],['imagens','imagens','Imagens'],['web','web','Web'],['contexto','contexto','Contexto']] as const;
type Aba=typeof ABAS[number][0];
type Imagem={id:string;url:string;tipo:string;origem:string|null};
export function NanoWorkspace({loja,menu,aoNavegar}:{loja:Loja;menu:[string,string][];aoNavegar:(rota:string)=>void}){
 const exclusivo=import.meta.env.VITE_NANO_MCP_ONLY === "1";
 const [raiz,setRaiz]=useState<Raiz>("engineering");
 const bloco=BLOCOS.find(b=>b.id===raiz)!;
 const matrizValida=validarMapa().length===0;
 const [aba,setAba]=useState<Aba>('graficos'),[ajustes,setAjustes]=useState(false),[acoesAbertas,setAcoesAbertas]=useState(false),[amplo,setAmplo]=useState(false),[pane,setPane]=useState<'chat'|'trabalho'>('chat');
 const [largura,setLargura]=useState(350),[altura,setAltura]=useState(640);
 const [fotos,setFotos]=useState<Imagem[]|null>(null),[erroFotos,setErroFotos]=useState(false);
 const [webStatus,setWebStatus]=useState<{ok:boolean;mensagem:string}|null>(null);
 const [webConferindo,setWebConferindo]=useState(false),[webVersao,setWebVersao]=useState(0);
 const arrasto=useRef<{x:number;largura:number}|null>(null);
 const {dados,recarregar}=useWorkspaceDados(loja.id);
 function navegar(rota:string){
  if(['/catalogo','/catalogo-espelho','/catalogo-aplicacao'].includes(rota)){abrir('tabela');return;}
  if(rota==='/imagens'){abrir('imagens');return;}
  if(rota==='/indicadores'){abrir('graficos');return;}
  aoNavegar(rota);
 }
 const chave='nano:workspace:dimensoes:'+loja.id;
 useEffect(()=>{try{const v=JSON.parse(localStorage.getItem(chave)??'null');if(v){setLargura(Math.max(280,Math.min(520,Number(v.largura)||350)));setAltura(Math.max(480,Math.min(820,Number(v.altura)||640)));}}catch{}},[chave]);
 function dimensionar(w:number,h:number){setLargura(w);setAltura(h);try{localStorage.setItem(chave,JSON.stringify({largura:w,altura:h}));}catch{}}
 useEffect(()=>{if(aba!=='imagens')return;let ativo=true;setFotos(null);setErroFotos(false);
  void supabase.from('produto_imagens').select('id,url,tipo,origem').eq('loja_id',loja.id).eq('aprovada',true).is('removida_em',null).limit(24).then(r=>{if(ativo){setFotos(r.error?[]:r.data??[]);setErroFotos(!!r.error);}});
  return()=>{ativo=false;};
 },[aba,loja.id]);
 const grupos=new Map<string,number>();
 for(const p of dados?.produtos??[]){const nome=dados?.nos.find(n=>n.id===p.taxonomia_no_id)?.nome??'Sem classificação registrada';grupos.set(nome,(grupos.get(nome)??0)+1);}
 const barras=[...grupos].sort((a,b)=>b[1]-a[1]),max=Math.max(1,...barras.map(x=>x[1]));
 function acao(rota:string){setAcoesAbertas(false);aoNavegar(rota);}
 function abrir(a:Aba){setAba(a);setPane('trabalho');}
 // Confere apenas a API PÚBLICA, pelo mesmo caminho que a vitrine usa.
 // Nenhum dado privado do lojista, cookie ou token de login é enviado.
 async function conferirWeb(){
  if(webConferindo)return;
  setWebConferindo(true);setWebStatus(null);
  try{
   const r=await fetch(SUPABASE_URL+"/functions/v1/loja-publica",{
    method:"POST",headers:{"content-type":"application/json",apikey:SUPABASE_CHAVE_PUBLICAVEL},
    body:JSON.stringify({slug:loja.slug,pagina:1}),
    signal:AbortSignal.timeout(20000),
   });
   if(!r.ok){setWebStatus({ok:false,mensagem:r.status===429?"Consultas limitadas temporariamente. Aguarde e tente novamente.":"Serviço público respondeu HTTP "+r.status+". Confira o catálogo na loja."});return;}
   const j=await r.json() as {loja?:{slug?:string;ambiente?:string};produtos?:unknown[];total?:number};
   if(j?.loja?.slug!==loja.slug||!Array.isArray(j.produtos)){
    setWebStatus({ok:false,mensagem:"A resposta do catálogo está incompleta. Nenhuma alteração foi feita."});return;
   }
   const quantidade=typeof j.total==="number"?j.total:j.produtos.length;
   setWebStatus({ok:true,mensagem:"API pública respondeu normalmente · "+quantidade.toLocaleString("pt-BR")+" item(ns) disponíveis nesta consulta · ambiente "+(j.loja.ambiente==="teste"?"teste":j.loja.ambiente==="producao"?"produção":"a conferir")+". A exibição visual continua na prévia abaixo."});
  }catch{
   setWebStatus({ok:false,mensagem:"Não foi possível consultar a API pública agora. Verifique a conexão e tente novamente."});
  }finally{setWebConferindo(false);}
 }
 function mover(e:PointerEvent<HTMLDivElement>){if(arrasto.current){const w=Math.max(280,Math.min(520,Math.round(arrasto.current.largura+arrasto.current.x-e.clientX)));dimensionar(w,altura);}}
 return <section className="ap-nano-workspace" data-nano-layout={exclusivo?"universal-mcp-only-v3":"aprovado-v2"}>
  <header className="ap-heading"><div><span className="ap-eyebrow">CONECTA.IA · NANO.IA · {loja.nome}</span><h1>{exclusivo?"Nano Studio · MCP_ONLY":"Estúdio do Nano"}</h1><p>{exclusivo?"Uma fila, uma identidade de tarefa, agentes externos OAuth. Resultados conferíveis.":"Conversa e resultados no mesmo espaço. Ações sob demanda, sem menus duplicados."}</p></div><div className="ap-heading-acoes"><button type="button" aria-expanded={acoesAbertas} aria-controls="ap-nano-acoes" onClick={()=>setAcoesAbertas(v=>!v)}>Ações do Nano <span aria-hidden="true">{acoesAbertas?'▴':'▾'}</span></button><button aria-expanded={ajustes} aria-controls="ap-chat-ajustes" onClick={()=>setAjustes(!ajustes)}><Icone nome="ajustes" tamanho={17}/> {exclusivo?"Ajustar painel":"Ajustar chat"}</button></div></header>
  {acoesAbertas&&<nav className="ap-nano-acoes" id="ap-nano-acoes" aria-label="Ações do Nano"><p>Ações operacionais. A Área de trabalho é o único lugar para visualizar Gráficos, Tabelas, Imagens, Web e Contexto.</p><div className="ap-nano-acoes-grid"><button type="button" onClick={()=>{setAcoesAbertas(false);void recarregar();}}>Atualizar dados do espelho</button>{menu.some(([rota])=>rota==='/fila')&&<button type="button" onClick={()=>acao('/fila')}>Revisar propostas</button>}{!exclusivo&&menu.some(([rota])=>rota==='/ferramentas')&&<button type="button" onClick={()=>acao('/ferramentas')}>Indexar e enriquecer</button>}{!exclusivo&&menu.some(([rota])=>rota==='/integracoes')&&<button type="button" onClick={()=>acao('/integracoes')}>Configurar provedores IA</button>}{!exclusivo&&menu.some(([rota])=>rota==='/parear')&&<button type="button" onClick={()=>acao('/parear')}>Conectar agente QR/MCP</button>}</div><small>{exclusivo?"Autorize o agente no cliente MCP e selecione a sessão na central de execução. ":""}Preparar uma proposta não aprova nem altera produtos, estoque ou notas fiscais.</small></nav>}
  {ajustes&&<div className="ap-chat-ajustes" id="ap-chat-ajustes"><label>Largura da conversa <output>{largura}px</output><input aria-label="Largura da conversa" type="range" min={280} max={520} step={10} value={largura} onChange={e=>dimensionar(Number(e.target.value),altura)}/></label><label>Altura da conversa <output>{altura}px</output><input aria-label="Altura da conversa" type="range" min={480} max={820} step={10} value={altura} onChange={e=>dimensionar(largura,Number(e.target.value))}/></label><button onClick={()=>dimensionar(320,640)}>Compacto</button><button onClick={()=>dimensionar(390,640)}>Smartphone</button><button onClick={()=>dimensionar(480,740)}>Amplo</button></div>}
  <nav className="ap-mobile-panes" aria-label="Áreas do Estúdio"><button aria-pressed={pane==='chat'} onClick={()=>{setPane('chat');setAcoesAbertas(false);}}>{exclusivo?"Execução":"Conversa"}</button><button aria-pressed={pane==='trabalho'} onClick={()=>{setPane('trabalho');setAcoesAbertas(false);}}>Área de trabalho</button><button type="button" className="ap-mobile-acoes" aria-label="Ações do Nano" aria-controls="ap-nano-acoes" aria-expanded={acoesAbertas} onClick={()=>setAcoesAbertas(v=>!v)}>Ações</button></nav>
  <div className={`ap-studio-layout ap-estudio-unificado ${amplo?'ap-chat-amplo':''}`} data-pane={pane} style={{'--chat-width':largura+'px','--chat-height':altura+'px'} as CSSProperties}>
   <section className="ap-work-panel"><header className="ap-work-header"><strong><AtivoAprovado nome="web" tamanho={27}/> Área de trabalho</strong><small>RESULTADOS CONFERÍVEIS</small></header><nav className="ap-work-tabs" aria-label="Artefatos do Nano">{ABAS.map(([id,ic,t])=><button key={id} aria-pressed={aba===id} onClick={()=>abrir(id)}><AtivoAprovado nome={ic} tamanho={18}/>{t}</button>)}</nav>
    <div className="ap-work-content" aria-live="polite">
     {exclusivo&&<section className="nano-matriz-unica" aria-label="Matriz Mestra no Estúdio"><span className="ap-eyebrow">MA DISPLAY · MATRIZ MESTRA {VERSAO_MATRIZ} · {BLOCOS.length} RAÍZES</span>{!matrizValida?<p role="alert">Contrato da matriz inválido. Nenhuma raiz liberada.</p>:<><nav aria-label="Raízes canônicas do Nano">{BLOCOS.map(b=><button key={b.id} type="button" aria-pressed={b.id===raiz} data-relacao={b.id===raiz?"ativa":bloco.depende.includes(b.id)?"origem":b.depende.includes(raiz)?"impacto":"neutra"} onClick={()=>setRaiz(b.id)}><IconeMA id={iconeDaRaiz(b.id)} tamanho={20} variante={b.id===raiz?"vermelho":"aco"}/>{b.nome}</button>)}</nav><h3>{bloco.nome}</h3><p>Autoridade: {bloco.autoridade} · Dependências: {bloco.depende.map(id=>BLOCOS.find(b=>b.id===id)?.nome).join(" · ")||"nenhuma"}</p><details><summary>Quality Gates ({bloco.gates.length})</summary><ul>{bloco.gates.map(g=><li key={g}>{g} — não medido nesta leitura</li>)}</ul></details><small>A seleção da raiz orienta a visualização; não altera a tarefa, o agente ou o consentimento.</small></>}</section>}
     {dados?.erro&&<p role="alert" className="ap-alerta">{dados.erro} <button onClick={recarregar}>Tentar novamente</button></p>}
     {aba==='graficos'&&<><span className="ap-eyebrow">ARTEFATO / GRÁFICO</span><h2>O catálogo em perspectiva.</h2><p>Distribuição por classificação registrada no espelho. Este recorte contém até 100 produtos e não representa vendas ou saldo.</p>{!dados?<p role="status">Consultando dados autorizados…</p>:barras.length?<div className="ap-chart" aria-label="Produtos por classificação">{barras.map(([n,v])=><div key={n}><span>{n}</span><div><i style={{width:100*v/max+'%'}}/></div><b>{v}</b></div>)}</div>:<p className="ap-empty">Nenhum produto disponível nesse recorte.</p>}<a href="#/catalogo-aplicacao">Conferir produtos e aplicações →</a></>}
     {aba==='tabela'&&<><span className="ap-eyebrow">ARTEFATO / TABELA</span><h2>Produtos do espelho.</h2><p>Até 100 registros da loja autenticada. Confira a ficha antes de propor alterações.</p><div className="ap-tablewrap"><table><thead><tr><th>SKU</th><th>Produto</th><th>Marca</th><th>Ficha</th></tr></thead><tbody>{dados?.produtos.map(p=><tr key={p.id}><td>{p.sku??'—'}</td><td>{p.nome??'A conferir'}</td><td>{p.marca??'A conferir'}</td><td><a href={`#/catalogo-espelho?q=${encodeURIComponent(p.sku??p.nome??'')}`}>Abrir ↗</a></td></tr>)}</tbody></table></div>{dados&&!dados.produtos.length&&<p className="ap-empty">Nenhum produto carregado.</p>}</>}
     {aba==='imagens'&&<><span className="ap-eyebrow">ARTEFATO / IMAGENS</span><h2>Evidências visuais.</h2><p>Somente imagens aprovadas desta loja. A origem permanece identificada.</p>{erroFotos?<p role="alert">Não foi possível carregar as imagens autorizadas.</p>:fotos===null?<p role="status">Consultando galeria…</p>:fotos.length?<div className="ap-imagens">{fotos.map(f=><figure key={f.id}><img src={f.url} alt={`Imagem aprovada · ${f.tipo}`} referrerPolicy="no-referrer"/><figcaption>{f.tipo==='gerada_ia'?'Sintética':f.tipo==='real'?'Foto real':'Ilustrativa'} · {f.origem??'Origem a conferir'}</figcaption></figure>)}</div>:<p className="ap-empty">Nenhuma imagem aprovada disponível.</p>}<a href="#/imagens">Abrir revisão de imagens →</a></>}
     {aba==='web'&&<><span className="ap-eyebrow">AMBIENTE / WEB</span><h2>Loja do cliente.</h2><p>Prévia da rota pública real. Não é sessão de browser remoto nem acesso ao Bling. A verificação abaixo consulta somente a API pública.</p><div className="ap-web-inspecao"><button type="button" disabled={webConferindo} onClick={()=>void conferirWeb()}>{webConferindo?"Conferindo catálogo…":"Conferir catálogo público"}</button><button type="button" onClick={()=>{setWebVersao(v=>v+1);setWebStatus(null);}}>Atualizar prévia</button><a href={`#/loja/${encodeURIComponent(loja.slug)}`} target="_blank" rel="noopener noreferrer">Abrir loja em outra aba ↗</a></div>{webStatus&&<p className={webStatus.ok?"ap-web-inspecao-ok":"ap-web-inspecao-erro"} role="status">{webStatus.mensagem}</p>}<iframe key={loja.id+":"+webVersao} className="ap-web-preview" title="Prévia pública da loja" src={`./#/loja/${encodeURIComponent(loja.slug)}`} loading="lazy"/></>}
     {aba==='contexto'&&<><span className="ap-eyebrow">AMBIENTE / CONTEXTO DA TAREFA</span><h2>Contexto da loja.</h2><dl className="ap-contexto"><div><dt>Loja autenticada</dt><dd>{loja.nome}</dd></div><div><dt>Origem</dt><dd>Espelho do ERP Bling</dd></div><div><dt>Ambiente</dt><dd>{loja.ambiente}</dd></div><div><dt>Revisão humana</dt><dd>{dados?.fila??'—'} propostas pendentes</dd></div></dl><p>{exclusivo?"A central de execução usa a fila existente e a autorização OAuth individual. Sem agente disponível, aguarde.":"Para indexar, revisar propostas, configurar modelos ou parear um agente, use Ações do Nano no topo."} Esta tela não cria sessão remota nem executa operações por conta própria.</p></>}
    </div>
   </section>
   <div className="ap-chat-splitter" role="separator" tabIndex={0} aria-label="Redimensionar largura da conversa" aria-orientation="vertical" aria-valuemin={280} aria-valuemax={520} aria-valuenow={largura} onPointerDown={e=>{arrasto.current={x:e.clientX,largura};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={mover} onPointerUp={e=>{arrasto.current=null;e.currentTarget.releasePointerCapture(e.pointerId);}} onPointerCancel={()=>{arrasto.current=null;}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();dimensionar(Math.max(280,Math.min(520,largura+(e.key==='ArrowLeft'?10:-10))),altura);}}}/>
   <section className="ap-chat-panel"><div className="ap-chat-caption"><span>{exclusivo?"EXECUÇÃO MCP":"CONVERSA"}</span><button onClick={()=>setAmplo(!amplo)} aria-label={amplo?'Voltar à área dividida':'Ampliar conversa'}><Icone nome={amplo?'recolher':'monitor'} tamanho={18}/></button></div><Assistente key={loja.id} loja={loja} menu={menu as Item[]} aoNavegar={navegar} identidadeCompacta/></section>

  </div>
  <footer className="ap-studio-ledger"><span>Fontes e evidências identificadas · loja autenticada</span><span>Estoque e dados fiscais preservados</span></footer>
 </section>;
}
