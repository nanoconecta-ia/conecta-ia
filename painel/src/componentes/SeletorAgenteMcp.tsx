import {useEffect,useRef,useState} from "react";
import {supabase} from "../supabase.ts";
import {consultarAgentesMcp,selecaoMcpValida,agentesOAuthUniversais,type AgenteMcp} from "../lib/reconexaoMcp.ts";
import "./reconexao-mcp.css";

/** Reconexão assistida: a autorização começa no cliente; não cria chaves nem transfere reservas. */
export function SeletorAgenteMcp({lojaId,valor,aoMudar,desabilitado=false,somenteOAuth=false}:{lojaId:string;valor:string;aoMudar:(v:string)=>void;desabilitado?:boolean;somenteOAuth?:boolean}){
 const [lista,setLista]=useState<AgenteMcp[]>([]);
 const [estado,setEstado]=useState<"verificando"|"pronto"|"erro">("verificando");
 const [perdeu,setPerdeu]=useState(false);
 const [verificado,setVerificado]=useState<number|null>(null);
 const atual=useRef(valor);atual.current=valor;
 const atualizar=useRef<()=>void>(()=>{});
 useEffect(()=>{
  let vivo=true,ocupado=false;
  setLista([]);setEstado("verificando");setPerdeu(false);setVerificado(null);aoMudar("");
  async function carregar(){
   if(!vivo||ocupado)return;ocupado=true;
   try{
    const recebidos=await consultarAgentesMcp(()=>supabase.rpc("mcp_agentes_enriquecimento",{p_loja:lojaId}));
    const agentes=somenteOAuth?agentesOAuthUniversais(recebidos):recebidos;
    if(!vivo)return;
    const anterior=atual.current;
    if(anterior&&!selecaoMcpValida(agentes,anterior)){aoMudar("");setPerdeu(true);}
    setLista(agentes);setEstado("pronto");setVerificado(Date.now());
   }catch{
    if(vivo){if(atual.current)setPerdeu(true);aoMudar("");setLista([]);setEstado("erro");setVerificado(null);}
   }finally{ocupado=false;}
  }
  atualizar.current=()=>{void carregar();};
  void carregar();
  const foco=()=>{if(document.visibilityState==="visible")void carregar();};
  window.addEventListener("focus",foco);document.addEventListener("visibilitychange",foco);
  const timer=window.setInterval(foco,20_000);
  return()=>{vivo=false;window.clearInterval(timer);window.removeEventListener("focus",foco);document.removeEventListener("visibilitychange",foco);atualizar.current=()=>{};};
 },[lojaId,aoMudar,somenteOAuth]);
 const valido=estado==="pronto"?selecaoMcpValida(lista,valor):"";
 return <section className="ma-reconexao-mcp" aria-label="Portaria MCP — reconexão assistida">
  <div className="ma-reconexao-cab"><strong>PORTARIA MCP · Reconexão assistida</strong><span role="status">{estado==="verificando"?"Verificando autorizações…":estado==="erro"?"Autorização não verificável":valido?"Agente autorizado":lista.length?"Selecione um agente autorizado":"Sem agente habilitado para propostas"}</span></div>
  <label>Agente MCP autorizado <select value={valido} disabled={desabilitado||estado!=="pronto"||!lista.length} onChange={e=>{aoMudar(e.target.value);if(e.target.value)setPerdeu(false);}}><option value="">Selecione o agente</option>{lista.map(a=><option key={a.agente} value={a.agente}>{a.nome} · {a.agente.startsWith("oauth:")?"OAuth":"MCP"} · {a.agente.slice(-8)}</option>)}</select></label>
  {perdeu&&<p role="alert">A autorização anterior não está disponível. Selecione novamente um agente válido. O produto e as tarefas existentes não foram alterados.</p>}
  {estado==="erro"&&<p role="alert">Não foi possível consultar o Porteiro. Envio MCP bloqueado até nova verificação.</p>}
  <div className="ma-reconexao-acoes">{somenteOAuth?<small>Abra o cliente MCP de sua escolha e autorize a Conecta.IA por OAuth.</small>:<a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Abrir ChatGPT para reconectar ↗</a>}<button type="button" className="sec" disabled={desabilitado} onClick={()=>atualizar.current()}>Verificar autorizações</button></div>
  <p className="suave">Reconecte o aplicativo no cliente MCP autorizado e retorne a esta aba. O produto permanece selecionado nesta tela. Nenhuma reserva é transferida ou reenviada automaticamente. Autorização disponível não significa execução confirmada.</p>
  {verificado!==null&&<small>Autorização consultada às {new Date(verificado).toLocaleTimeString("pt-BR")} · atualização a cada 20 s com a aba visível.</small>}
 </section>;
}
