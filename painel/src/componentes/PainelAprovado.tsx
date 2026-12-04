import { MarcaConectaNova } from "./MarcaConectaNova.tsx";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { Loja } from "../lib/dados.ts";
import { AtivoAprovado, AtivosMobisSemLegado } from "./AtivoAprovado.tsx";
import { Icone } from "./Icone.tsx";
import { VERSAO_LOCAL, rotuloVersao } from "../lib/versao.ts";
import "../workspace-aprovado.css";
import "../painel-paleta-legivel.css";
import "../contraste-wcag-pr427.css";
import "../ma-display-prismatic.css";
import { PERFIS, lerPerfil, gravarPerfil, aplicarPerfil } from "../lib/perfilCor.ts";
import { PREFERENCIAS, lerPreferencia, armazemLocal, aplicarTema, gravarPreferencia, type Preferencia } from "../lib/tema.ts";
import marcaMobis from "../assets/marcas/mobis-logo-oficial-2027.png";
import { urlLojaPublica } from "../lib/lojaHost.ts";

import { ControleMA } from "./ControleMA.tsx";
import { MODELOS_CONECTA,TEMAS_CONECTA,TIPOGRAFIAS_MOBIS,lerAparencia,gravarAparencia,atalhosConecta,modeloConecta } from "../lib/aparenciaConecta.ts";
import { tipografiaPublica } from "../lib/layoutMobis.ts";
import { IconeMA } from "./IconeMA.tsx";
import { iconeAplicativoMA } from "../lib/maAplicativos.ts";
import "../conecta-identidade-2027.css";

const PRINCIPAIS=[
 ["/","Conecta.IA","inicio"],["/estudio","Estúdio do Nano","nano"],["/conectores","Conectores e agentes","nano"],
 ["/catalogo-aplicacao","Catálogo inteligente","catalogo"],["/taxonomia","Matriz e taxonomia","matriz"],
 ["/catalogo-espelho","Espelho do ERP","contexto"],["/fila","Fila de revisão","revisao"],
 ["/ferramentas","Indexar e enriquecer","taxonomia"],
] as const;
export function PainelAprovado({loja,caminho,menu,children,menuMovel,recolhido,aoMenu,aoRecolher,aoBusca,aoSair,aoAgente,res}:{
 loja:Loja|null;caminho:string;menu:[string,string][];children:ReactNode;menuMovel:boolean;recolhido:boolean;
 aoMenu:()=>void;aoRecolher:()=>void;aoBusca:()=>void;aoSair:()=>void;aoAgente:()=>void;res:{esq:number;dir:number};
}){
 const titulo=caminho==="/"?"Início":caminho==="/estudio"||caminho==="/assistente"?"Estúdio do Nano":caminho==="/demonstracao-cadastro"?"Demonstração do cadastro":menu.find(x=>x[0]===caminho)?.[1]??"Área de trabalho";
 const nano=caminho==="/estudio"||caminho==="/assistente";
 const mobis=loja?.slug==="mobis";
 const [aparencia,setAparencia]=useState(()=>lerAparencia(armazemLocal()));
 const mudarAparencia=(modelo:unknown,tipografia:unknown)=>{
  const nova={modelo:modeloConecta(modelo),tipografia:tipografiaPublica(tipografia)};
  setAparencia(nova);gravarAparencia(armazemLocal(),nova.modelo,nova.tipografia);
 };
 const modeloAtual=MODELOS_CONECTA.find(m=>m.id===aparencia.modelo)!;
 const [perfil,setPerfil]=useState(()=>lerPerfil(armazemLocal()));
 const [tema,setTema]=useState<Preferencia>(()=>lerPreferencia(armazemLocal()));
 const [leitura,setLeitura]=useState<"confortavel"|"ampliada">(()=>{
  try{return localStorage.getItem("conecta:leitura")==="ampliada"?"ampliada":"confortavel";}catch{return "confortavel";}
 });
 const mudarPerfil=(id:string)=>{setPerfil(id);gravarPerfil(armazemLocal(),id);aplicarPerfil(id);};
 const mudarTema=(id:Preferencia)=>{setTema(id);gravarPreferencia(armazemLocal(),id);aplicarTema(id);};
 const mudarLeitura=(id:"confortavel"|"ampliada")=>{setLeitura(id);try{localStorage.setItem("conecta:leitura",id);}catch{/* preferência local facultativa */}};
 return <AtivosMobisSemLegado.Provider value={loja?.slug==="mobis"}><div className={`conecta-aprovado ${menuMovel?"ap-menu-aberto":""} ${recolhido?"ap-recolhido":""}`} data-conecta-layout="aprovado-v2" data-ma-display={loja?.slug==="mobis"?"prismatic":undefined} data-area={nano?"nano":"painel"} data-leitura={leitura} data-conecta-modelo={aparencia.modelo} data-conecta-tipografia={aparencia.tipografia} style={{"--res-esq":res.esq+"px","--res-dir":res.dir+"px"} as CSSProperties}>
  {menuMovel&&<button className="ap-menu-fundo" aria-label="Fechar menu de navegação" onClick={aoMenu}/>}
  <aside className="ap-sidebar" id="menu-principal" aria-label="Menu principal">
   <a className="ap-identidade" href="#/"><MarcaConectaNova/></a>
   <div className="ap-loja-marca">{loja?.slug==="mobis"?<span className="ap-marca-window"><img src={marcaMobis} alt="Mobis Autopeças"/></span>:<strong>{loja?.nome??"Seu ambiente"}</strong>}<small>{loja?.slug==="mobis"?"LOJA PILOTO":"AMBIENTE INTERNO"}</small></div>
   <span className="ap-nav-label">ESPELHAMENTO</span>
   <nav>{PRINCIPAIS.filter(([r])=>r==="/estudio"||r==="/"||menu.some(x=>x[0]===r)).map(([r,t,ic])=><a key={r} title={t} aria-label={t} href={`#${r}`} aria-current={caminho===r||(r==="/estudio"&&caminho==="/assistente")?"page":undefined} className={caminho===r||(r==="/estudio"&&caminho==="/assistente")?"ativo":""} onClick={()=>{if(menuMovel)aoMenu();}}>{mobis?<span className="ap-ativo" data-ativo-estado="ma-display" data-ativo-chave={ic}><IconeMA id={iconeAplicativoMA(r)} tamanho={32} variante="aco"/></span>:<AtivoAprovado nome={ic}/>}<span>{t}</span></a>)}</nav>
   {loja&&<a className="ap-loja-link" href={urlLojaPublica(loja.slug, window.location.href)} target="_blank" rel="noopener noreferrer"><AtivoAprovado nome="inicio"/><span>Abrir loja pública ↗</span></a>}
   <details className="ap-modulos"><summary>Todos os módulos <span>+</span></summary><nav>{menu.filter(x=>!PRINCIPAIS.some(p=>p[0]===x[0])).map(([r,t])=><a key={r} title={t} aria-label={t} href={`#${r}`} onClick={()=>{if(menuMovel)aoMenu();}} aria-current={caminho===r?"page":undefined}>{mobis?<IconeMA id={iconeAplicativoMA(r)} tamanho={28} variante="aco"/>:<Icone nome="caixas" tamanho={16}/>}<span>{t}</span></a>)}</nav></details>
   <div className="ap-sidebar-fim"><div className="ap-protecao"><strong>Origem física preservada</strong><span>Bling · estoque e dados fiscais<br/>Conecta.IA · aplicações e revisão</span></div><button onClick={aoSair} className="ap-perfil"><span className="ap-avatar">{loja?.nome.slice(0,2).toUpperCase()??"IA"}</span><span><strong>{loja?.nome??"Minha conta"}</strong><small>Sair da conta</small></span></button><button className="ap-recolher" onClick={aoRecolher} aria-label={recolhido?"Expandir menu":"Recolher menu"}>{mobis?<ControleMA nome="recolher"/>:<Icone nome="recolher" tamanho={16}/>}</button></div>
  </aside>
  <div className="ap-corpo">
   <header className="ap-topbar"><button className="ap-menu-abrir" aria-label={menuMovel?"Fechar navegação":"Abrir navegação"} aria-expanded={menuMovel} onClick={aoMenu}>{mobis?<ControleMA nome={menuMovel?"fechar":"menu"}/>:<Icone nome="menu" tamanho={20}/>}</button><div className="ap-caminho">Conecta.IA <span>/</span> <b>{titulo}</b></div><button className="ap-busca" onClick={aoBusca} aria-label="Abrir paleta de comandos">{mobis?<ControleMA nome="busca"/>:<Icone nome="busca" tamanho={16}/>}<span>Buscar módulos e ações</span><kbd>Ctrl K</kbd></button><details className="ap-preferencias">
    <summary aria-label="Personalizar cores e tamanho de letra">{mobis?<ControleMA nome="ajustes"/>:<>◉ </>}<span>Aparência</span></summary>
    <div className="ap-preferencias-painel">
     <strong>Personalizar painel</strong>
     <label>Modelo de trabalho<select aria-label="Modelo de trabalho Conecta.IA" value={aparencia.modelo} onChange={e=>mudarAparencia(e.target.value,aparencia.tipografia)}>
      {MODELOS_CONECTA.map(m=><option key={m.id} value={m.id}>{m.nome}</option>)}
     </select></label>
     <label>Tema rápido<select aria-label="Tema rápido Conecta.IA" value={TEMAS_CONECTA.find(t=>t.perfil===perfil&&t.tema===tema)?.id??""} onChange={e=>{const t=TEMAS_CONECTA.find(t=>t.id===e.target.value);if(t){mudarPerfil(t.perfil);mudarTema(t.tema);}}}>
      <option value="">Personalizado / automático</option>{TEMAS_CONECTA.map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}
     </select></label>
     <label>Tipografia<select aria-label="Tipografia Conecta.IA" value={aparencia.tipografia} onChange={e=>mudarAparencia(aparencia.modelo,e.target.value)}>
      {TIPOGRAFIAS_MOBIS.map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}
     </select></label>
     <small>MA Display usa fontes alternativas até a incorporação da fonte licenciada.</small>
     <label>Paleta de cores<select aria-label="Paleta do Conecta.IA" value={perfil} onChange={e=>mudarPerfil(e.target.value)}>
      {PERFIS.map(p=><option value={p.id} key={p.id}>{p.rotulo}</option>)}
     </select></label>
     <label>Modo de contraste<select aria-label="Modo de contraste do Conecta.IA" value={tema} onChange={e=>mudarTema(e.target.value as Preferencia)}>
      {PREFERENCIAS.map(p=><option value={p.valor} key={p.valor}>{p.rotulo}</option>)}
     </select></label>
     <label>Tamanho da leitura<select aria-label="Tamanho de leitura do painel" value={leitura} onChange={e=>mudarLeitura(e.target.value as "confortavel"|"ampliada")}>
      <option value="confortavel">Confortável</option><option value="ampliada">Ampliado</option>
     </select></label>
     <small>As preferências ficam neste navegador e não modificam as cores da loja.</small>
    </div>
   </details><span className="ap-ambiente">{loja?.ambiente==="producao"?"Ambiente interno":"Ambiente de teste"}</span><button className="ap-estudio-abrir" onClick={aoAgente} aria-label={nano?"Nano.IA":"Estúdio Nano"}>{mobis?<ControleMA nome="agentes"/>:<AtivoAprovado nome="nano" tamanho={28}/> }<span>{nano?"Nano.IA":"Estúdio Nano"}</span></button></header>
   <main className="ap-content">
    {caminho==="/"&&loja&&<section className="ap-modelo-atalhos" aria-label="Atalhos do modelo selecionado">
      <header><span>WORKSPACE · {modeloAtual.nome}</span><small>{modeloAtual.descricao}</small></header>
      <nav>{atalhosConecta(aparencia.modelo,menu).map(([r,t])=><a key={r} href={"#"+r} aria-label={"Atalho: "+t}><IconeMA id={iconeAplicativoMA(r)} tamanho={28} variante="grafite"/><span>{t}</span></a>)}</nav>
    </section>}
    {children}
   </main>
   <footer className="ap-ledger" role="status" aria-label="Estado do painel"><span>CONECTA.IA · {loja?.nome??"Ambiente autenticado"}</span><span>Interface aprovada · v{rotuloVersao(VERSAO_LOCAL)}</span></footer>
  </div>
 </div></AtivosMobisSemLegado.Provider>;
}
