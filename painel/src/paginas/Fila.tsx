import { useEffect, useState } from "react";
import { supabase } from "../supabase.ts";
import type { Loja } from "../lib/dados.ts";
import { GaleriaProduto } from "../componentes/GaleriaProduto.tsx";
import { MidiasPendentesMcp } from "../componentes/MidiasPendentesMcp.tsx";
import { EnriquecerCatalogo } from "../componentes/EnriquecerCatalogo.tsx";
import { IconeMA } from "../componentes/IconeMA.tsx";
import { iconeMAParaPeca } from "../lib/maIcones.ts";
import { iconeDaCategoria } from "../lib/icones.ts";
import { qualidadeFila, type BaseQualidadeFila } from "../lib/qualidadeFila.ts";
import { pedirAoNanoNaConversa } from "../lib/contextoPagina.ts";

type Item = {id:string;produto_id:string;campo:string;valor:unknown;fonte:string|null;confianca:number|null;status:string};
type Codigo = {id:string;produto_id:string;tipo:string;valor:string;status:string;fonte:string|null};
type Aplicacao = {id:string;produto_id:string;modelo:string;motorizacao:string|null;ano_inicial:number|null;ano_final:number|null;status:string;fonte:string|null;codigo_oem:string|null};
type Imagem = {id:string;produto_id:string;aprovada:boolean;tipo:string;origem:string|null};
type No = {id:string;nome:string;slug:string;pai_id:string|null};
type Produto = BaseQualidadeFila & {id:string;bling_id:string|null;taxonomia_no_id:string|null;categoria_bling_id:string|null;publicado:boolean;estoque:number|null;sincronizado_em:string|null};
type Dados = {produtos:Produto[];itens:Item[];codigos:Codigo[];aplicacoes:Aplicacao[];imagens:Imagem[];nos:No[]};
const texto=(v:unknown)=>v==null||v===""?"Pendente":typeof v==="string"?v:JSON.stringify(v);
const txt=(v:unknown)=>texto(v).replace(/<[^>]*>/g," ").replace(/&nbsp;/gi," ");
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
 const [pend,codPend,appPend,imgPend,nos]=await Promise.all([
  paginas<Item>((a,b)=>supabase.from("produto_enriquecimento").select("id,produto_id,campo,valor,fonte,confianca,status").eq("loja_id",lojaId).eq("status","a_confirmar").order("id").range(a,b)),
  paginas<Codigo>((a,b)=>supabase.from("produto_codigos").select("id,produto_id,tipo,valor,status,fonte").eq("loja_id",lojaId).eq("status","a_confirmar").order("id").range(a,b)),
  paginas<Aplicacao>((a,b)=>supabase.from("produto_aplicacoes").select("id,produto_id,modelo,motorizacao,ano_inicial,ano_final,status,fonte,codigo_oem").eq("loja_id",lojaId).eq("status","a_confirmar").order("id").range(a,b)),
  paginas<Imagem>((a,b)=>supabase.from("produto_imagens").select("id,produto_id,aprovada,tipo,origem").eq("loja_id",lojaId).eq("aprovada",false).is("removida_em",null).order("id").range(a,b)),
  paginas<No>((a,b)=>supabase.from("taxonomia_nos").select("id,nome,slug,pai_id").order("id").range(a,b))
 ]);
 const ids=[...new Set([...pend,...codPend,...appPend,...imgPend].map(i=>i.produto_id))];
 const dados:Dados={produtos:[],itens:[],codigos:[],aplicacoes:[],imagens:[],nos};
 for(let i=0;i<ids.length;i+=50){
  const lote=ids.slice(i,i+50);
  const [p,e,c,a,m]=await Promise.all([
   paginas<Produto>((x,y)=>supabase.from("produtos").select(COLS).eq("loja_id",lojaId).in("id",lote).order("id").range(x,y)),
   paginas<Item>((x,y)=>supabase.from("produto_enriquecimento").select("id,produto_id,campo,valor,fonte,confianca,status").eq("loja_id",lojaId).in("produto_id",lote).order("id").range(x,y)),
   paginas<Codigo>((x,y)=>supabase.from("produto_codigos").select("id,produto_id,tipo,valor,status,fonte").eq("loja_id",lojaId).in("produto_id",lote).order("id").range(x,y)),
   paginas<Aplicacao>((x,y)=>supabase.from("produto_aplicacoes").select("id,produto_id,modelo,motorizacao,ano_inicial,ano_final,status,fonte,codigo_oem").eq("loja_id",lojaId).in("produto_id",lote).order("id").range(x,y)),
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
 return {p,itens,codigos,aplicacoes,imagens,nos,tax,qualidade,total};
}
export function Fila({loja}:{loja:Loja}){
 const [dados,setDados]=useState<Dados|null>(null),[erro,setErro]=useState(""),[ciclo,setCiclo]=useState(0),[aberto,setAberto]=useState<string|null>(null),[ocupado,setOcupado]=useState(""),[pode,setPode]=useState(false),[selecionados,setSelecionados]=useState<string[]>([]),[lote,setLote]=useState(10),[busca,setBusca]=useState("");
 const [qr,setQr]=useState(false),[envio,setEnvio]=useState(false),[avisoQr,setAvisoQr]=useState(""),[conversaQr,setConversaQr]=useState<string|null>(null);
 const recarregar=()=>setCiclo(c=>c+1);
 useEffect(()=>{let vivo=true;setQr(false);setAvisoQr("");setConversaQr(null);
  const verificar=()=>{void Promise.resolve(supabase.rpc("chat_qr_disponivel",{p_loja:loja.id})).then(({data,error})=>{if(vivo)setQr(!error&&data?.disponivel===true&&data?.online===true)}).catch(()=>{if(vivo)setQr(false)});};
  verificar();const timer=window.setInterval(verificar,15000);
  return()=>{vivo=false;window.clearInterval(timer)};
 },[loja.id]);
 useEffect(()=>{let vivo=true;setDados(null);setErro("");setPode(false);
  void lerFila(loja.id).then(d=>{if(vivo)setDados(d)}).catch(()=>{if(vivo)setErro("Não foi possível conferir a fila completa. Nenhuma contagem ou nota presumida.")});
  void supabase.rpc("pode_administrar_loja",{p_loja_id:loja.id}).then(({data})=>{if(vivo)setPode(data===true)});
  return()=>{vivo=false};
 },[loja.id,ciclo]);
 useEffect(()=>{setAberto(null);setSelecionados([]);setBusca("");},[loja.id]);
 const grupos=(dados?.produtos??[]).map(p=>resumo(p,dados!)).filter(g=>g.total>0).sort((a,b)=>a.qualidade.nota-b.qualidade.nota||(a.p.sku??"").localeCompare(b.p.sku??""));
 const visiveis=grupos.filter(g=>[g.p.sku,g.p.nome].some(v=>(v??"").toLowerCase().includes(busca.toLowerCase())));
 const ficha=grupos.find(g=>g.p.id===aberto);
 const idsValidos=selecionados.filter(id=>grupos.some(g=>g.p.id===id&&g.p.situacao==="A"));
 async function decidir(id:string,decisao:"aprovar"|"rejeitar"){
  setOcupado(id);setErro("");
  try{const r=await supabase.functions.invoke("assistente",{body:{loja_id:loja.id,acao:"decidir",id,decisao}});
   if(r.error||r.data?.erro)setErro("Não foi possível registrar a decisão.");else recarregar();
  }catch{setErro("Falha ao registrar a decisão.");}finally{setOcupado("");}
 }
 async function enviarAoAgente(id?:string){
  const alvos=grupos.filter(g=>g.p.situacao==="A"&&!!g.p.sku&&(id?g.p.id===id:idsValidos.includes(g.p.id))).slice(0,id?1:lote);
  if(!pode||!qr||envio||!alvos.length)return;
  const texto="Enriqueça estes SKUs pela Ordem Mestra 16B via ferramentas MCP. Confira ID e duplicidade no ERP; pesquise fontes, aplicações, OEM/EAN, descrições, taxonomia/ícones e SEO. Registre propostas individuais na fila; não aprove, grave no ERP nem publique. Informe pendências e resultados por SKU: "+JSON.stringify(alvos.map(g=>g.p.sku));
  if(texto.length>1000){setAvisoQr("O lote excede a capacidade da ponte QR. Reduza a seleção; nenhum pedido enviado.");return;}
  setEnvio(true);setAvisoQr("");setConversaQr(null);
  try{
   const presenca=await supabase.rpc("chat_qr_disponivel",{p_loja:loja.id});
   if(presenca.error||presenca.data?.disponivel!==true||presenca.data?.online!==true){setQr(false);setAvisoQr("Agente sem escuta ativa. Nenhum pedido enviado.");return;}
   const r=await supabase.functions.invoke("assistente",{body:{loja_id:loja.id,acao:"chat_qr_perguntar",texto,idempotency_key:crypto.randomUUID()}});
   if(!r.error&&r.data?.codigo==="agente_qr_em_espera"&&typeof r.data?.conversa_id==="string"){setConversaQr(r.data.conversa_id);setAvisoQr("Pedido recebido pela fila QR. Aguardando o agente; fichas ainda não confirmadas.");}
   else if(!r.error&&!r.data?.erro&&typeof r.data?.conversa_id==="string"&&r.data?.resposta!=null){setConversaQr(r.data.conversa_id);setAvisoQr("O agente respondeu. Confira as propostas efetivamente registradas; resposta não é homologação.");recarregar();}
   else setAvisoQr("Entrega não confirmada. Confira o histórico do agente antes de repetir.");
  }catch{setAvisoQr("Entrega não confirmada. Confira o histórico antes de repetir.");}finally{setEnvio(false);}
 }
 function pedirLote(){
  const alvos=grupos.filter(g=>idsValidos.includes(g.p.id)).slice(0,lote);
  if(!alvos.length)return;
  pedirAoNanoNaConversa("Enriqueça os produtos físicos selecionados, individualmente, segundo a Ordem Mestra 16B. Confira identidade e fontes, não invente dados, mantenha taxonomia e ícones existentes, apresente ficha completa e envie propostas à fila. Não aprove, publique ou grave no ERP. IDs e SKUs: "+alvos.map(g=>g.p.id+" / "+(g.p.sku??"sem SKU")).join("; "));
 }
 return <section className="cartao" aria-label="Fila de aprovação por produto">
  <header className="ap-heading"><div><span className="ap-eyebrow">MA DISPLAY · PORTEIRO</span><h1>Fila de aprovação</h1><p>Revise o cadastro de ponta a ponta por produto físico. Confiança da proposta não é qualidade do cadastro.</p></div><button className="sec" onClick={recarregar}>Atualizar</button></header>
  {erro&&<p role="alert" className="msg-erro">{erro}</p>}
  <div className="ap-metricas">{[["Produtos na fila",grupos.length],["Campos, códigos, aplicações e fotos",grupos.reduce((n,g)=>n+g.total,0)],["Baixa qualidade / bloqueados",grupos.filter(g=>g.qualidade.nivel==="vermelho").length],["Incompletos",grupos.filter(g=>g.qualidade.nivel==="amarelo").length],["Completos nos critérios",grupos.filter(g=>g.qualidade.nivel==="verde").length]].map(([r,n])=><article key={r}><span>{r}</span><strong>{dados?n:"—"}</strong></article>)}</div>
  <p className="suave">Índice de completude: dez critérios observáveis, pesos iguais. Vermelho abaixo de 60% ou não ativo, amarelo de 60 a 99%, verde 100%. Não equivale a homologação; publicação depende do porteiro. Propostas pendentes não aumentam a nota.</p>
  <div className="linha"><label>Buscar SKU ou produto <input value={busca} onChange={e=>setBusca(e.target.value)}/></label><label>Produtos por lote <select value={lote} onChange={e=>setLote(Number(e.target.value))}>{[1,10,25,50].map(n=><option key={n}>{n}</option>)}</select></label><button className="sec" disabled={!dados||!pode} onClick={()=>setSelecionados(visiveis.filter(g=>g.p.situacao==="A").slice(0,lote).map(g=>g.p.id))}>Selecionar até {lote} ativos</button><button disabled={!pode||!idsValidos.length} onClick={pedirLote}>Preparar pedido ao Nano ({Math.min(lote,idsValidos.length)})</button></div>
  <div className="linha"><span role="status">{qr?"Agente QR em escuta":"Agente QR sem escuta confirmada"}</span><button disabled={!pode||!qr||envio||!idsValidos.length} onClick={()=>void enviarAoAgente()}>{envio?"Enviando ao agente…":"Enriquecer automaticamente com agente conectado"}</button></div>
  {avisoQr&&<p role="status">{avisoQr} {conversaQr&&<a href="#/assistente">Conferir histórico do agente</a>}</p>}
  <p className="suave">O botão automático envia o pedido pela ponte QR existente, sem usar a chave LLM do Conecta. Requer cliente em escuta. A ponte de conversa tem prazo limitado; não é um worker persistente de 50 produtos. O pedido manual apenas preenche a conversa.</p>
  <EnriquecerCatalogo loja={loja} idsSelecionados={idsValidos.slice(0,lote)}/>
  {dados===null?<p>{erro?"Fila indisponível.":"Carregando…"}</p>:<div className="rolagem"><table><thead><tr><th>Selecionar</th><th>Produto / SKU</th><th>Taxonomia</th><th>Completude</th><th>Pendências</th><th>Situação</th></tr></thead><tbody>
   {visiveis.map(g=><tr key={g.p.id} style={{borderLeft:"4px solid "+cores[g.qualidade.nivel]}}><td><input type="checkbox" aria-label={"Selecionar "+(g.p.sku??g.p.nome)} checked={idsValidos.includes(g.p.id)} disabled={!pode||g.p.situacao!=="A"} onChange={e=>setSelecionados(s=>e.target.checked?[...new Set([...s,g.p.id])]:s.filter(id=>id!==g.p.id))}/></td><td><button className="sec" onClick={()=>setAberto(g.p.id)}><strong>{g.p.sku??"sem SKU"}</strong><br/>{g.p.nome??"Sem nome"}</button></td><td><IconeMA id={g.tax?iconeMAParaPeca(iconeDaCategoria(g.tax.slug,g.tax.nome)):null} tamanho={30}/>{g.nos.map(n=>n.nome).join(" › ")||"Sem classificação"}</td><td><strong style={{color:cores[g.qualidade.nivel]}}>{g.qualidade.nota}% · {rotulos[g.qualidade.nivel]}</strong></td><td>{g.total}</td><td>{g.p.situacao} · {g.p.publicado?"Publicado":"Não publicado"}</td></tr>)}
  </tbody></table>{!visiveis.length&&<p>Nenhum produto neste recorte.</p>}</div>}
  {ficha&&<div className="catalogo-ficha-fundo" role="presentation"><section className="catalogo-ficha" role="dialog" aria-modal="false" aria-label="Ficha completa de aprovação">
   <div className="catalogo-ficha-topo"><span>FICHA ADMINISTRATIVA · ERP E PROPOSTAS</span><button className="sec" onClick={()=>setAberto(null)}>Fechar</button></div>
   <h2>{ficha.p.nome}</h2><p>SKU: {ficha.p.sku??"Pendente"} · ID Bling: {ficha.p.bling_id??"Pendente"}</p>
   <p style={{color:cores[ficha.qualidade.nivel]}}><strong>{ficha.qualidade.nota}% · {rotulos[ficha.qualidade.nivel]}</strong></p>
   <ul>{ficha.qualidade.criterios.map(([n,ok])=><li key={n}>{ok?"✓":"○"} {n}</li>)}</ul>
   <button disabled={!pode||!qr||envio||ficha.p.situacao!=="A"||!ficha.p.sku} onClick={()=>void enviarAoAgente(ficha.p.id)}>Enriquecer este produto com agente conectado</button><h3>Dados atuais no espelho</h3><dl className="catalogo-ficha-campos">{[["Marca",ficha.p.marca],["GTIN/EAN",ficha.p.gtin],["Categoria Bling",ficha.p.categoria_bling_id],["Taxonomia",ficha.nos.map(n=>n.nome).join(" › ")],["Peso (kg)",ficha.p.peso_kg],["Largura (cm)",ficha.p.largura_cm],["Altura (cm)",ficha.p.altura_cm],["Profundidade (cm)",ficha.p.profundidade_cm],["Saldo espelhado",ficha.p.estoque],["Última sincronização",ficha.p.sincronizado_em]].map(([n,v])=><div key={n}><dt>{n}</dt><dd>{texto(v)}</dd></div>)}</dl>
   <h4>Descrição curta</h4><p>{txt(ficha.p.descricao_curta)}</p><h4>Descrição complementar</h4><p>{txt(ficha.p.descricao_complementar)}</p>
   <h3>Propostas de campos — antes e depois</h3><div className="rolagem"><table><thead><tr><th>Campo</th><th>Atual</th><th>Proposto</th><th>Fonte / confiança</th><th>Decisão</th></tr></thead><tbody>{ficha.itens.filter(i=>i.status==="a_confirmar").map(i=><tr key={i.id}><td>{i.campo}</td><td>{txt((ficha.p as unknown as Record<string,unknown>)[({marca_peca:"marca",descricao_longa:"descricao_complementar",categoria_sugerida:"categoria_bling_id"} as Record<string,string>)[i.campo]??i.campo])}</td><td>{txt(i.valor)}</td><td>{i.fonte??"Sem fonte"} · {i.confianca==null?"—":Math.round(i.confianca*100)+"%"}</td><td><button disabled={!pode||!!ocupado||!i.fonte} onClick={()=>void decidir(i.id,"aprovar")}>Aprovar</button><button className="perigo" disabled={!pode||!!ocupado} onClick={()=>void decidir(i.id,"rejeitar")}>Rejeitar</button></td></tr>)}</tbody></table></div>
   <h3>Códigos e intercâmbios</h3>{ficha.codigos.length?ficha.codigos.map(c=><p key={c.id}><strong>{c.tipo}: {c.valor}</strong> · {c.status} · {c.fonte??"Sem fonte"}</p>):<p>Nenhum código registrado.</p>}
   <h3>Aplicações veiculares</h3>{ficha.aplicacoes.length?ficha.aplicacoes.map(a=><p key={a.id}><strong>{a.modelo} · {a.motorizacao??"Motor pendente"}</strong> · {a.ano_inicial??"?"}–{a.ano_final??"não comprovado"} · {a.status} · OEM {a.codigo_oem??"pendente"} · {a.fonte??"Sem fonte"}</p>):<p>Nenhuma aplicação registrada.</p>}
   <p className="suave">Códigos e aplicações são exibidos com o estado real; a homologação técnica permanece no fluxo autorizado.</p>
   <GaleriaProduto key={ficha.p.id} loja={loja} produtoId={ficha.p.id} sku={ficha.p.sku??null} aoDecidir={recarregar}/>
   <a href={"#/studio?produto="+encodeURIComponent(ficha.p.id)}>Abrir Studio do produto</a>
  </section></div>}
  <MidiasPendentesMcp loja={loja}/>
 </section>;
}
