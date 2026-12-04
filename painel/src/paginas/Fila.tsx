import { SeletorAgenteMcp } from "../componentes/SeletorAgenteMcp.tsx";
import { verificarAgenteMcp, estadoReservaMcp, podeEncerrarReservaMcp } from "../lib/reconexaoMcp.ts";
import { useEffect, useState } from "react";
import { ContextoMcpLocal, useContextoMcpLocal } from "../componentes/ContextoMcpLocal.tsx";
import { reconciliarContexto, type ContextoRecuperavel } from "../lib/contextoRecuperavel.ts";
import { supabase } from "../supabase.ts";
import type { Loja } from "../lib/dados.ts";
import { GaleriaProduto } from "../componentes/GaleriaProduto.tsx";
import { MidiasPendentesMcp } from "../componentes/MidiasPendentesMcp.tsx";
import { EnriquecerCatalogo } from "../componentes/EnriquecerCatalogo.tsx";
import { IconeMA } from "../componentes/IconeMA.tsx";
import { iconeMAParaPeca } from "../lib/maIcones.ts";
import { iconeDaCategoria } from "../lib/icones.ts";
import { qualidadeFila, type BaseQualidadeFila } from "../lib/qualidadeFila.ts";

type RastroProposta = {mcp_tarefa_id?:string|null;mcp_tentativa?:number|null;coletado_em?:string|null;confianca?:number|null};
type Item = RastroProposta & {id:string;produto_id:string;campo:string;valor:unknown;fonte:string|null;confianca:number|null;status:string};
type Codigo = RastroProposta & {id:string;produto_id:string;tipo:string;valor:string;status:string;fonte:string|null};
type Aplicacao = RastroProposta & {id:string;produto_id:string;modelo:string;motorizacao:string|null;ano_inicial:number|null;ano_final:number|null;status:string;fonte:string|null;codigo_oem:string|null};
type Imagem = {id:string;produto_id:string;aprovada:boolean;tipo:string;origem:string|null};
type No = {id:string;nome:string;slug:string;pai_id:string|null};
type Produto = BaseQualidadeFila & {id:string;bling_id:string|null;taxonomia_no_id:string|null;categoria_bling_id:string|null;publicado:boolean;estoque:number|null;sincronizado_em:string|null};
type TarefaMcp = {id:string;produto_id:string;status:string;tentativas:number;criado_em:string;lease_ate:string|null};
type Dados = {tarefas:TarefaMcp[];produtos:Produto[];itens:Item[];codigos:Codigo[];aplicacoes:Aplicacao[];imagens:Imagem[];nos:No[]};
const texto=(v:unknown)=>v==null||v===""?"Pendente":typeof v==="string"?v:JSON.stringify(v);
const txt=(v:unknown)=>texto(v).replace(/<[^>]*>/g," ").replace(/&nbsp;/gi," ");
function RastroDaProposta({r}:{r:RastroProposta}){
 const data=r.coletado_em?new Date(r.coletado_em):null;
 return <span className="suave" style={{display:"block",overflowWrap:"anywhere",fontSize:"0.8rem"}}>
  {data&&Number.isFinite(data.getTime())?<span>Coleta: {data.toLocaleDateString("pt-BR")} · </span>:<span>Data não informada · </span>}
  {r.mcp_tarefa_id?<span title={r.mcp_tarefa_id}>Tarefa MCP: {r.mcp_tarefa_id} · tentativa {r.mcp_tentativa??"não informada"}</span>:<span>Sem vínculo MCP registrado</span>}
 </span>;
}
const cores={vermelho:"#B91C1C",amarelo:"#A16207",verde:"#15803D"} as const;
const rotulos={vermelho:"Baixa / bloqueada",amarelo:"Incompleta",verde:"Completa nos critérios medidos"} as const;
const COLS="id,bling_id,sku,nome,marca,gtin,descricao_curta,descricao_complementar,peso_kg,largura_cm,altura_cm,profundidade_cm,situacao,taxonomia_no_id,categoria_bling_id,publicado,estoque,sincronizado_em";
async function paginas<T>(buscar:(inicio:number,fim:number)=>PromiseLike<{data:unknown;error:unknown}>):Promise<T[]>{
 const linhas:T[]=[];
 for(let i=0;i<20000;i+=200){
  const r=await buscar(i,i+199);
  if(r.error||!Array.isArray(r.data))throw new Error("Consulta incompleta");
  linhas.push(...r.data as T[]);
  if(r.data.length<200)return linhas;
 }
 throw new Error("Limite de leitura atingido; contagem indisponível.");
}
async function lerFila(lojaId:string):Promise<Dados>{
 const [pend,codPend,appPend,imgPend,nos,tarefas]=await Promise.all([
  paginas<Item>((a,b)=>supabase.from("produto_enriquecimento").select("id,produto_id,campo,valor,fonte,confianca,status,coletado_em,mcp_tarefa_id,mcp_tentativa").eq("loja_id",lojaId).eq("status","a_confirmar").order("id").range(a,b)),
  paginas<Codigo>((a,b)=>supabase.from("produto_codigos").select("id,produto_id,tipo,valor,status,fonte,confianca,coletado_em,mcp_tarefa_id,mcp_tentativa").eq("loja_id",lojaId).eq("status","a_confirmar").order("id").range(a,b)),
  paginas<Aplicacao>((a,b)=>supabase.from("produto_aplicacoes").select("id,produto_id,modelo,motorizacao,ano_inicial,ano_final,status,fonte,codigo_oem,confianca,coletado_em,mcp_tarefa_id,mcp_tentativa").eq("loja_id",lojaId).eq("status","a_confirmar").order("id").range(a,b)),
  paginas<Imagem>((a,b)=>supabase.from("produto_imagens").select("id,produto_id,aprovada,tipo,origem").eq("loja_id",lojaId).eq("aprovada",false).is("removida_em",null).order("id").range(a,b)),
  paginas<No>((a,b)=>supabase.from("taxonomia_nos").select("id,nome,slug,pai_id").order("id").range(a,b)),
  paginas<TarefaMcp>((a,b)=>supabase.from("enriquecimento_tarefas").select("id,produto_id,status,tentativas,criado_em,lease_ate").eq("loja_id",lojaId).like("tipo","mcp:cadastro%").order("criado_em",{ascending:false}).order("id").range(a,b))
 ]);
 const ultimas=[...new Map(tarefas.slice().reverse().map(t=>[t.produto_id,t])).values()];
 const abertas=ultimas.filter(t=>t.status!=="concluida");
 const ids=[...new Set([...pend,...codPend,...appPend,...imgPend,...abertas].map(i=>i.produto_id))];
 const dados:Dados={produtos:[],itens:[],codigos:[],aplicacoes:[],imagens:[],nos,tarefas:ultimas};
 for(let i=0;i<ids.length;i+=50){
  const lote=ids.slice(i,i+50);
  const [p,e,c,a,m]=await Promise.all([
   paginas<Produto>((x,y)=>supabase.from("produtos").select(COLS).eq("loja_id",lojaId).in("id",lote).order("id").range(x,y)),
   paginas<Item>((x,y)=>supabase.from("produto_enriquecimento").select("id,produto_id,campo,valor,fonte,confianca,status,coletado_em,mcp_tarefa_id,mcp_tentativa").eq("loja_id",lojaId).in("produto_id",lote).order("id").range(x,y)),
   paginas<Codigo>((x,y)=>supabase.from("produto_codigos").select("id,produto_id,tipo,valor,status,fonte,confianca,coletado_em,mcp_tarefa_id,mcp_tentativa").eq("loja_id",lojaId).in("produto_id",lote).order("id").range(x,y)),
   paginas<Aplicacao>((x,y)=>supabase.from("produto_aplicacoes").select("id,produto_id,modelo,motorizacao,ano_inicial,ano_final,status,fonte,codigo_oem,confianca,coletado_em,mcp_tarefa_id,mcp_tentativa").eq("loja_id",lojaId).in("produto_id",lote).order("id").range(x,y)),
   paginas<Imagem>((x,y)=>supabase.from("produto_imagens").select("id,produto_id,aprovada,tipo,origem").eq("loja_id",lojaId).in("produto_id",lote).is("removida_em",null).order("id").range(x,y))
  ]);
  dados.produtos.push(...p);dados.itens.push(...e);dados.codigos.push(...c);dados.aplicacoes.push(...a);dados.imagens.push(...m);
 }
 if(dados.produtos.length!==ids.length)throw new Error("Há propostas sem produto identificável.");
 return dados;
}
function caminho(p:Produto,nos:No[]){
 const mapa=new Map(nos.map(n=>[n.id,n])),visitados=new Set<string>(),lista:No[]=[];
 let id=p.taxonomia_no_id;
 while(id&&!visitados.has(id)){visitados.add(id);const no=mapa.get(id);if(!no)break;lista.unshift(no);id=no.pai_id;}
 return lista;
}
function resumo(p:Produto,d:Dados){
 const itens=d.itens.filter(i=>i.produto_id===p.id),codigos=d.codigos.filter(i=>i.produto_id===p.id),aplicacoes=d.aplicacoes.filter(i=>i.produto_id===p.id),imagens=d.imagens.filter(i=>i.produto_id===p.id);
 const nos=caminho(p,d.nos),tax=nos[nos.length-1];
 const qualidade=qualidadeFila(p,tax?.nome??null,{oem:codigos.some(c=>c.tipo==="oem"&&c.status==="aprovado"&&!!c.fonte),aplicacao:aplicacoes.some(a=>a.status==="aprovado"&&!!a.fonte&&!!a.codigo_oem&&a.ano_inicial!=null&&a.ano_final!=null&&a.ano_final>=a.ano_inicial),imagem:imagens.some(i=>i.aprovada)});
 const total=itens.filter(i=>i.status==="a_confirmar").length+codigos.filter(i=>i.status==="a_confirmar").length+aplicacoes.filter(i=>i.status==="a_confirmar").length+imagens.filter(i=>!i.aprovada).length;
 return {p,itens,codigos,aplicacoes,imagens,nos,tax,qualidade,total,tarefa:d.tarefas.find(t=>t.produto_id===p.id)};
}
export function Fila({loja,usuarioId}:{loja:Loja;usuarioId?:string}){
 const [dados,setDados]=useState<Dados|null>(null),[erro,setErro]=useState(""),[ciclo,setCiclo]=useState(0),[aberto,setAberto]=useState<string|null>(null),[ocupado,setOcupado]=useState(""),[pode,setPode]=useState(false),[selecionados,setSelecionados]=useState<string[]>([]),[lote,setLote]=useState(10),[busca,setBusca]=useState("");
 const [agenteMcp,setAgenteMcp]=useState("");
 const contexto=useContextoMcpLocal(usuarioId,loja.id,"fila");
 const [resultadoContexto,setResultadoContexto]=useState("");
 const [recuperandoContexto,setRecuperandoContexto]=useState(false);
 const [versaoContexto,setVersaoContexto]=useState(0);
 const [agoraMcp,setAgoraMcp]=useState(Date.now());
 useEffect(()=>{const t=window.setInterval(()=>setAgoraMcp(Date.now()),20_000);return()=>window.clearInterval(t)},[]);
 const [envio,setEnvio]=useState(false),[avisoMcp,setAvisoMcp]=useState("");
 const recarregar=()=>setCiclo(c=>c+1);
 useEffect(()=>{setAvisoMcp("");},[loja.id]);
 useEffect(()=>{let vivo=true;setDados(null);setErro("");setPode(false);
  void lerFila(loja.id).then(d=>{if(vivo)setDados(d)}).catch(()=>{if(vivo)setErro("Não foi possível conferir a fila completa. Nenhuma contagem ou nota presumida.")});
  void supabase.rpc("pode_administrar_loja",{p_loja_id:loja.id}).then(({data})=>{if(vivo)setPode(data===true)});
  return()=>{vivo=false};
 },[loja.id,ciclo]);
 useEffect(()=>{setAberto(null);setSelecionados([]);setBusca("");},[loja.id]);
 const grupos=(dados?.produtos??[]).map(p=>resumo(p,dados!)).filter(g=>g.total>0||(g.tarefa&&g.tarefa.status!=="concluida")).sort((a,b)=>a.qualidade.nota-b.qualidade.nota||(a.p.sku??"").localeCompare(b.p.sku??""));
 const visiveis=grupos.filter(g=>[g.p.sku,g.p.nome].some(v=>(v??"").toLowerCase().includes(busca.toLowerCase())));
 const ficha=grupos.find(g=>g.p.id===aberto);
 const idsValidos=selecionados.filter(id=>grupos.some(g=>g.p.id===id&&g.p.situacao==="A"));
 function salvarContexto(ids=idsValidos,fichaId=aberto,termo=busca,max=lote){
  if(!dados||!pode)return;
  contexto.salvar({busca:termo,filtro:"todos",modo:"texto",lote:max as ContextoRecuperavel["lote"],produtos:ids,ficha:fichaId,tarefas:dados.tarefas.filter(t=>ids.includes(t.produto_id)||t.produto_id===fichaId).map(t=>({produto:t.produto_id,id:t.id}))});
 }
 async function recuperarContexto(){
  if(!contexto.salvo||!pode||recuperandoContexto)return;
  setRecuperandoContexto(true);setResultadoContexto("");setAgenteMcp("");
  try{
   const c=contexto.salvo;
   const [atual,acesso]=await Promise.all([lerFila(loja.id),supabase.rpc("pode_administrar_loja",{p_loja_id:loja.id})]);
   if(acesso.error||acesso.data!==true)throw Error("sem acesso");
   const validos=atual.produtos.map(p=>({id:p.id,situacao:p.situacao,tarefa:atual.tarefas.find(t=>t.produto_id===p.id)?.id}));
   const r=reconciliarContexto(c,validos);
   setVersaoContexto(v=>v+1);setDados(atual);setSelecionados(r.produtos);setAberto(r.ficha);setBusca(c.busca);setLote(c.lote);
   setResultadoContexto(`${r.produtos.length} produto(s) conferido(s). ${r.omitidos} indisponível(is) · ${r.tarefasAlteradas} tarefa(s) alterada(s). Confira o estado atual e escolha um agente novamente. Nenhum envio realizado.`);
  }catch{setResultadoContexto("Contexto não recuperado: não foi possível confirmar a fila e o acesso.");}finally{setRecuperandoContexto(false);}
 }
 async function decidir(id:string,decisao:"aprovar"|"rejeitar"){
  setOcupado(id);setErro("");
  try{const r=await supabase.functions.invoke("assistente",{body:{loja_id:loja.id,acao:"decidir",id,decisao}});
   if(r.error||r.data?.erro)setErro("Não foi possível registrar a decisão.");else recarregar();
  }catch{setErro("Falha ao registrar a decisão.");}finally{setOcupado("");}
 }
 async function encerrarMcp(tarefa:TarefaMcp){
  if(!pode||envio||!podeEncerrarReservaMcp(tarefa)||!window.confirm("Encerrar esta tarefa pendente ou vencida? O histórico será preservado. Se necessário, solicite uma nova tarefa ao agente autorizado."))return;
  setEnvio(true);setAvisoMcp("");
  try{
   const r=await supabase.rpc("mcp_encerrar_tarefa",{p_loja:loja.id,p_tarefa:tarefa.id,p_produto:tarefa.produto_id});
   if(r.error||r.data?.ok!==true){setAvisoMcp("Encerramento não confirmado. Uma reserva ativa não pode ser encerrada.");return;}
   setAvisoMcp("Tarefa encerrada. Selecione o agente e solicite uma nova pesquisa.");recarregar();
  }catch{setAvisoMcp("Encerramento não confirmado; consulte a fila.");}finally{setEnvio(false);}
 }
 async function compartilharMcp(id?:string){
  const alvos=grupos.filter(g=>g.p.situacao==="A"&&!!g.p.sku&&(id?g.p.id===id:idsValidos.includes(g.p.id))).slice(0,id?1:lote);
  if(!pode||envio||recuperandoContexto||!alvos.length||!agenteMcp)return;
  setEnvio(true);setAvisoMcp("");
  try{
   if(!await verificarAgenteMcp(()=>supabase.rpc("mcp_agentes_enriquecimento",{p_loja:loja.id}),agenteMcp)){
    setAgenteMcp("");setAvisoMcp("Agente indisponível. Reconecte e selecione a autorização válida. O contexto e a fila foram preservados; nada foi reenviado.");return;
   }
   const r=await supabase.functions.invoke("enriquecimento-fila",{body:{loja_id:loja.id,acao:"enfileirar_mcp",escopo:"selecionados",produto_ids:alvos.map(g=>g.p.id),confirmar:true,agente_mcp:agenteMcp,limite:id?1:lote}});
   if(r.error||r.data?.ok!==true||!Array.isArray(r.data.tarefas)||!Array.isArray(r.data.ignoradas)){setAvisoMcp("Solicitação não confirmada. Confira a fila antes de repetir.");return;}
   setAvisoMcp(r.data.tarefas.length+" produto(s) com tarefa registrada ("+r.data.criadas+" nova(s)); "+r.data.ignoradas.length+" não elegível(is). Aguardando consumo pelo plugin.");
   recarregar();
  }catch{setAvisoMcp("Solicitação não confirmada. Confira a fila antes de repetir.");}finally{setEnvio(false);}
 }
 return <section className="cartao" aria-label="Fila de aprovação por produto">
  <header className="ap-heading"><div><span className="ap-eyebrow">MA DISPLAY · PORTEIRO</span><h1>Fila de aprovação</h1><p>Revise o cadastro de ponta a ponta por produto físico. Confiança da proposta não é qualidade do cadastro.</p></div><button className="sec" onClick={recarregar}>Atualizar</button></header>
  {erro&&<p role="alert" className="msg-erro">{erro}</p>}
  <div className="ap-metricas">{[["Produtos na fila",grupos.length],["Campos, códigos, aplicações e fotos",grupos.reduce((n,g)=>n+g.total,0)],["Baixa qualidade / bloqueados",grupos.filter(g=>g.qualidade.nivel==="vermelho").length],["Incompletos",grupos.filter(g=>g.qualidade.nivel==="amarelo").length],["Completos nos critérios",grupos.filter(g=>g.qualidade.nivel==="verde").length]].map(([r,n])=><article key={r}><span>{r}</span><strong>{dados?n:"—"}</strong></article>)}</div>
  <p className="suave">Índice de completude: dez critérios observáveis, pesos iguais. Vermelho abaixo de 60% ou não ativo, amarelo de 60 a 99%, verde 100%. Não equivale a homologação; publicação depende do porteiro. Propostas pendentes não aumentam a nota.</p>
  <ContextoMcpLocal contexto={contexto} ocupado={!dados||!pode||envio||!!ocupado||recuperandoContexto} aoRecuperar={()=>void recuperarContexto()} aoSalvar={()=>salvarContexto()} resultado={resultadoContexto}/>
  <div className="linha"><label>Buscar SKU ou produto <input value={busca} onChange={e=>{setBusca(e.target.value);salvarContexto(idsValidos,aberto,e.target.value);}}/></label><label>Produtos por lote <select value={lote} onChange={e=>{setLote(Number(e.target.value));salvarContexto(idsValidos,aberto,busca,Number(e.target.value));}}>{[1,10,25,50].map(n=><option key={n}>{n}</option>)}</select></label><button className="sec" disabled={!dados||!pode} onClick={()=>{const ids=visiveis.filter(g=>g.p.situacao==="A").slice(0,lote).map(g=>g.p.id);setSelecionados(ids);salvarContexto(ids);}}>Selecionar até {lote} ativos</button></div>
  <div className="linha"><SeletorAgenteMcp key={loja.id} lojaId={loja.id} valor={agenteMcp} aoMudar={setAgenteMcp} desabilitado={!pode||envio}/><button disabled={!pode||envio||!idsValidos.length||!agenteMcp} onClick={()=>void compartilharMcp()}>{envio?"Registrando…":"Enriquecer via plugin MCP"}</button></div>
  {avisoMcp&&<p role="status">{avisoMcp}</p>}
  <p className="suave">O clique registra tarefas persistentes. Um cliente MCP em execução as reivindica e devolve propostas. Conexão do plugin não garante que o agente esteja executando; consulte o estado real da fila. Sem QR Code ou chave LLM do Conecta.</p>
  {dados&&<div className="ap-metricas">{[["Aguardando agente","na_fila"],["Reservadas pelo agente","reivindicada"],["Pesquisa encerrada","concluida"],["Bloqueadas/falhas","falhou"]].map(([nome,estado])=><article key={estado}><span>{nome}</span><strong>{dados.tarefas.filter(t=>t.status===estado).length}</strong></article>)}</div>}
  <EnriquecerCatalogo key={versaoContexto} loja={loja} idsSelecionados={recuperandoContexto?[]:idsValidos.slice(0,lote)}/>
  {dados===null?<p>{erro?"Fila indisponível.":"Carregando…"}</p>:<div className="rolagem"><table><thead><tr><th>Selecionar</th><th>Produto / SKU</th><th>Taxonomia</th><th>Completude</th><th>Pendências</th><th>Situação</th></tr></thead><tbody>
   {visiveis.map(g=><tr key={g.p.id} style={{borderLeft:"4px solid "+cores[g.qualidade.nivel]}}><td><input type="checkbox" aria-label={"Selecionar "+(g.p.sku??g.p.nome)} checked={idsValidos.includes(g.p.id)} disabled={!pode||g.p.situacao!=="A"} onChange={e=>{const ids=e.target.checked?[...new Set([...idsValidos,g.p.id])]:idsValidos.filter(id=>id!==g.p.id);setSelecionados(ids);salvarContexto(ids);}}/></td><td><button className="sec" onClick={()=>{setAberto(g.p.id);salvarContexto(idsValidos,g.p.id);}}><strong>{g.p.sku??"sem SKU"}</strong><br/>{g.p.nome??"Sem nome"}</button></td><td><IconeMA id={g.tax?iconeMAParaPeca(iconeDaCategoria(g.tax.slug,g.tax.nome)):null} tamanho={30}/>{g.nos.map(n=>n.nome).join(" › ")||"Sem classificação"}</td><td><strong style={{color:cores[g.qualidade.nivel]}}>{g.qualidade.nota}% · {rotulos[g.qualidade.nivel]}</strong></td><td>{g.total}</td><td>{g.p.situacao} · {g.p.publicado?"Publicado":"Não publicado"}{g.tarefa&&<><br/><strong>MCP: {g.tarefa.status==="na_fila"?"Aguardando agente":g.tarefa.status==="reivindicada"?(estadoReservaMcp(g.tarefa,agoraMcp)==="reserva_ativa"?"Reserva ativa":estadoReservaMcp(g.tarefa,agoraMcp)==="reserva_vencida"?"Reserva vencida · exige revisão":"Reserva sem prazo confirmado"):g.tarefa.status==="concluida"?"Pesquisa encerrada":"Bloqueada/falhou"}</strong></>}</td></tr>)}
  </tbody></table>{!visiveis.length&&<p>Nenhum produto neste recorte.</p>}</div>}
  {ficha&&<div className="catalogo-ficha-fundo" role="presentation"><section className="catalogo-ficha" role="dialog" aria-modal="false" aria-label="Ficha completa de aprovação">
   <div className="catalogo-ficha-topo"><span>FICHA ADMINISTRATIVA · ERP E PROPOSTAS</span><button className="sec" onClick={()=>{setAberto(null);salvarContexto(idsValidos,null);}}>Fechar</button></div>
   <h2>{ficha.p.nome}</h2><p>SKU: {ficha.p.sku??"Pendente"} · ID Bling: {ficha.p.bling_id??"Pendente"}</p>
   <p style={{color:cores[ficha.qualidade.nivel]}}><strong>{ficha.qualidade.nota}% · {rotulos[ficha.qualidade.nivel]}</strong></p>
   <ul>{ficha.qualidade.criterios.map(([n,ok])=><li key={n}>{ok?"✓":"○"} {n}</li>)}</ul>
   {ficha.tarefa&&(ficha.tarefa.status==="na_fila"||ficha.tarefa.status==="reivindicada")&&<button type="button" className="sec" disabled={!pode||envio||!podeEncerrarReservaMcp(ficha.tarefa,agoraMcp)} onClick={()=>void encerrarMcp(ficha.tarefa!)}>Encerrar tarefa pendente ou vencida</button>}
   <button disabled={!pode||envio||!agenteMcp||ficha.p.situacao!=="A"||!ficha.p.sku} onClick={()=>void compartilharMcp(ficha.p.id)}>Enriquecer este produto via plugin MCP</button><h3>Dados atuais no espelho</h3><dl className="catalogo-ficha-campos">{[["Marca",ficha.p.marca],["GTIN/EAN",ficha.p.gtin],["Categoria Bling",ficha.p.categoria_bling_id],["Taxonomia",ficha.nos.map(n=>n.nome).join(" › ")],["Peso (kg)",ficha.p.peso_kg],["Largura (cm)",ficha.p.largura_cm],["Altura (cm)",ficha.p.altura_cm],["Profundidade (cm)",ficha.p.profundidade_cm],["Saldo espelhado",ficha.p.estoque],["Última sincronização",ficha.p.sincronizado_em]].map(([n,v])=><div key={n}><dt>{n}</dt><dd>{texto(v)}</dd></div>)}</dl>
   <h4>Descrição curta</h4><p>{txt(ficha.p.descricao_curta)}</p><h4>Descrição complementar</h4><p>{txt(ficha.p.descricao_complementar)}</p>
   <h3>Propostas de campos — antes e depois</h3><div className="rolagem"><table><thead><tr><th>Campo</th><th>Atual</th><th>Proposto</th><th>Fonte / confiança</th><th>Decisão</th></tr></thead><tbody>{ficha.itens.filter(i=>i.status==="a_confirmar").map(i=><tr key={i.id}><td>{i.campo}</td><td>{txt((ficha.p as unknown as Record<string,unknown>)[({marca_peca:"marca",descricao_longa:"descricao_complementar",categoria_sugerida:"categoria_bling_id"} as Record<string,string>)[i.campo]??i.campo])}</td><td>{txt(i.valor)}</td><td>{i.fonte??"Sem fonte"} · {i.confianca==null?"—":Math.round(i.confianca*100)+"%"}<RastroDaProposta r={i}/></td><td><button disabled={!pode||!!ocupado||!i.fonte} onClick={()=>void decidir(i.id,"aprovar")}>Aprovar</button><button className="perigo" disabled={!pode||!!ocupado} onClick={()=>void decidir(i.id,"rejeitar")}>Rejeitar</button></td></tr>)}</tbody></table></div>
   <h3>Códigos e intercâmbios</h3>{ficha.codigos.length?ficha.codigos.map(c=><p key={c.id}><strong>{c.tipo}: {c.valor}</strong> · {c.status} · {c.fonte??"Sem fonte"} · {c.confianca==null?"Confiança não informada":Math.round(c.confianca*100)+"%"}<RastroDaProposta r={c}/></p>):<p>Nenhum código registrado.</p>}
   <h3>Aplicações veiculares</h3>{ficha.aplicacoes.length?ficha.aplicacoes.map(a=><p key={a.id}><strong>{a.modelo} · {a.motorizacao??"Motor pendente"}</strong> · {a.ano_inicial??"?"}–{a.ano_final??"não comprovado"} · {a.status} · OEM {a.codigo_oem??"pendente"} · {a.fonte??"Sem fonte"} · {a.confianca==null?"Confiança não informada":Math.round(a.confianca*100)+"%"}<RastroDaProposta r={a}/></p>):<p>Nenhuma aplicação registrada.</p>}
   <p className="suave">Códigos e aplicações são exibidos com o estado real; a homologação técnica permanece no fluxo autorizado.</p>
   <GaleriaProduto key={ficha.p.id} loja={loja} produtoId={ficha.p.id} sku={ficha.p.sku??null} aoDecidir={recarregar}/>
   <a href={"#/studio?produto="+encodeURIComponent(ficha.p.id)}>Abrir Studio do produto</a>
  </section></div>}
  <MidiasPendentesMcp loja={loja}/>
 </section>;
}
