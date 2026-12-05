import { useState, useRef, useCallback } from "react";
import { supabase } from "../supabase.ts";
import { SeletorAgenteMcp } from "./SeletorAgenteMcp.tsx";
import { verificarAgenteMcp } from "../lib/reconexaoMcp.ts";
import { alvoUnicoNanoMcp, pedidoNanoMcp, tarefaConfirmadaNanoMcp, type AlvoNanoMcp } from "../lib/nanoMcpFirst.ts";

type Tarefa = { id:string; status:string; criado_em:string; tentativas:number; lease_ate:string|null; mcp_agente_autorizado:string|null };
type Vinculo = { id:string; mcp_tarefa_id:string|null; mcp_tentativa:number|null; mcp_agente:string|null; status:string };
const tabelasPropostas = ["produto_enriquecimento","produto_codigos","produto_aplicacoes"] as const;
type Atividade = { id:string; criado_em:string; tipo:string; ferramenta:string|null; resumo:string|null };
export function NanoMcpFirst({lojaId}:{lojaId:string}) {
  const exclusivo=import.meta.env.VITE_NANO_MCP_ONLY === "1";
  const [sku,setSku]=useState("");
  const [alvo,setAlvo]=useState<AlvoNanoMcp|null>(null);
  const [agente,setAgente]=useState("");
  const [confirmar,setConfirmar]=useState(false);
  const [ocupado,setOcupado]=useState(false);
  const [erro,setErro]=useState("");
  const [aviso,setAviso]=useState("");
  const [tarefa,setTarefa]=useState("");
  const [historico,setHistorico]=useState<{tarefas:Tarefa[];atividades:Atividade[];vinculos:Vinculo[];parcial:boolean}|null>(null);
  const lock=useRef(false);
  const mudarAgente=useCallback((v:string)=>{setAgente(v);setConfirmar(false);},[]);
  async function executar(fn:()=>Promise<void>) {
    if(lock.current)return;
    lock.current=true;setOcupado(true);setErro("");setAviso("");
    try{await fn();}catch(e){setErro(e instanceof Error?e.message:"Operação não confirmada. Consulte a fila antes de repetir.");}
    finally{lock.current=false;setOcupado(false);}
  }
  function limparAlvo(){setAlvo(null);setConfirmar(false);setTarefa("");setHistorico(null);}
  async function buscar(){
    limparAlvo();
    const codigo=sku.trim();
    if(!codigo||codigo.length>80)throw new Error("Informe o SKU exato do Bling.");
    const r=await supabase.from("produtos").select("id,sku,nome,situacao").eq("loja_id",lojaId).eq("sku",codigo).eq("situacao","A").limit(2);
    if(r.error)throw new Error("Não foi possível conferir o espelho.");
    setAlvo(alvoUnicoNanoMcp(r.data,codigo));
  }
  async function lerHistorico(p:AlvoNanoMcp){
    const [t,a,...propostas]=await Promise.all([
      supabase.from("enriquecimento_tarefas").select("id,status,criado_em,tentativas,lease_ate,mcp_agente_autorizado").eq("loja_id",lojaId).eq("produto_id",p.id).like("tipo","mcp:cadastro%").order("criado_em",{ascending:false}).order("id").limit(21),
      supabase.from("agente_atividades").select("id,criado_em,tipo,ferramenta,resumo").eq("loja_id",lojaId).eq("produto_id",p.id).eq("origem","gateway_mcp").order("criado_em",{ascending:false}).order("id").limit(21),
      ...tabelasPropostas.map(tab=>supabase.from(tab).select("id,mcp_tarefa_id,mcp_tentativa,mcp_agente,status").eq("loja_id",lojaId).eq("produto_id",p.id).order("id").limit(101))
    ]);
    if(t.error||a.error||!Array.isArray(t.data)||!Array.isArray(a.data)||propostas.some(r=>r.error||!Array.isArray(r.data))){setHistorico(null);throw new Error("Histórico não verificável. Nenhuma conclusão foi presumida.");}
    setHistorico({tarefas:t.data.slice(0,20) as Tarefa[],atividades:a.data.slice(0,20) as Atividade[],vinculos:propostas.flatMap(r=>(r.data??[]).slice(0,100) as Vinculo[]),parcial:t.data.length>20||a.data.length>20||propostas.some(r=>(r.data?.length??0)>100)});
  }
  async function solicitar(){
    if(!alvo||tarefa)return;
    const body=pedidoNanoMcp(lojaId,alvo,agente,confirmar);
    setConfirmar(false);
    if(!await verificarAgenteMcp(()=>supabase.rpc("mcp_agentes_enriquecimento",{p_loja:lojaId}),agente)){
      setAgente("");throw new Error("Autorização indisponível. Reconecte e selecione novamente; nada foi enviado.");
    }
    const {data,error}=await supabase.functions.invoke("enriquecimento-fila",{body});
    if(error)throw new Error("Entrega não confirmada. Consulte a fila antes de repetir.");
    const id=tarefaConfirmadaNanoMcp(data,alvo.id);
    setTarefa(id);setAviso("Solicitação persistida. Aguardando reivindicação pelo agente autorizado; não significa execução ou aprovação.");
    // Consulta posterior separada: falha de histórico não invalida o envio já confirmado.
    try{await lerHistorico(alvo);}catch{setErro("Tarefa confirmada, mas histórico indisponível. Consulte a fila; não reenvie.");}
  }
  return <section className="cartao" style={{minWidth:0,overflowWrap:"anywhere"}} aria-label="Nano.IA MCP First">
    <h2>{exclusivo?"Central de execução MCP_ONLY":"Nano.IA · Agente MCP"}</h2>
    <p>OAuth sem QR Code. Pesquisa cadastral individual por agente autorizado. Não inicia conversa remota, não usa o motor de IA interno e não aprova nem publica.</p>
    <label>SKU exato do Bling <input value={sku} maxLength={80} disabled={ocupado} onChange={e=>{setSku(e.target.value);limparAlvo();setErro("");setAviso("");}}/></label>
    <button type="button" disabled={ocupado||!sku.trim()} onClick={()=>void executar(buscar)}>Conferir produto</button>
    {alvo&&<><p><strong>{alvo.sku} · {alvo.nome??"Sem nome informado"}</strong><br/><small>ID: {alvo.id} · ativo no espelho; o Porteiro valida elegibilidade no envio.</small></p>
    <SeletorAgenteMcp lojaId={lojaId} valor={agente} aoMudar={mudarAgente} desabilitado={ocupado} somenteOAuth={exclusivo}/>
    <p className="suave">Este modo aceita somente sessão OAuth. A lista de autorizações não comprova que o agente está consumindo a fila.</p>
    <label className="marcar-linha"><input type="checkbox" checked={confirmar} disabled={ocupado||!agente.startsWith("oauth:")||!!tarefa} onChange={e=>setConfirmar(e.target.checked)}/> Autorizo a pesquisa deste produto pelo agente selecionado.</label>
    <button type="button" disabled={ocupado||!confirmar||!agente.startsWith("oauth:")||!!tarefa} onClick={()=>void executar(solicitar)}>Registrar solicitação MCP</button>
    <button type="button" className="sec" disabled={ocupado} onClick={()=>void executar(()=>lerHistorico(alvo))}>Consultar histórico do produto</button>
    {tarefa&&<p>Solicitação confirmada: <code>{tarefa}</code></p>}
    </>}
    {erro&&<p role="alert">{erro}</p>}{aviso&&<p role="status">{aviso}</p>}
    {historico&&<section aria-label="Histórico MCP do produto"><h3>Tarefas persistidas</h3>
      {historico.parcial&&<p role="status">Histórico parcial: até 20 tarefas, 20 atividades e 100 propostas de cada tipo. Não é auditoria integral.</p>}
      <p className="suave">Propostas vinculadas pela tarefa, tentativa e agente persistidos. A contagem não comprova aprovação nem conclusão; tentativas sem proposta visível não são inferidas como falhas.</p>
      {historico.tarefas.length===0?<p>Nenhuma tarefa encontrada.</p>:<ul>{historico.tarefas.map(t=><li key={t.id}><code>{t.id}</code> · {t.status} · tentativa {t.tentativas} · {new Date(t.criado_em).toLocaleString("pt-BR")}
        {Number.isInteger(t.tentativas)&&t.tentativas>0&&t.tentativas<=3&&<ul>{Array.from({length:t.tentativas},(_,i)=>i+1).map(n=><li key={n}>Tentativa {n} · {historico.vinculos.filter(v=>t.mcp_agente_autorizado&&v.mcp_tarefa_id===t.id&&v.mcp_tentativa===n&&v.mcp_agente===t.mcp_agente_autorizado).length} proposta vinculada(s)</li>)}</ul>}
      </li>)}</ul>}
      <h3>Atividades externas do produto</h3><p className="suave">Resumos informados pelo agente não comprovam conclusão e não estão necessariamente vinculados à tarefa acima.</p>
      {historico.atividades.length===0?<p>Nenhuma atividade registrada.</p>:<ul>{historico.atividades.map(a=><li key={a.id}>{new Date(a.criado_em).toLocaleString("pt-BR")} · {a.tipo} · {a.ferramenta??"atividade"}{a.resumo?" — "+a.resumo:""}</li>)}</ul>}
    </section>}
    <p><a href="#/fila">Acompanhar fila e propostas</a>{!exclusivo&&<> · <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Abrir ChatGPT</a></>}</p>
  </section>;
}
