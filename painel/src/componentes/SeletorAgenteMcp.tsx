import {useEffect,useState} from "react";
import {supabase} from "../supabase.ts";
export function SeletorAgenteMcp({lojaId,valor,aoMudar,desabilitado=false}:{lojaId:string;valor:string;aoMudar:(v:string)=>void;desabilitado?:boolean}){
 const [lista,setLista]=useState<{agente:string;nome:string}[]>([]);
 const [erro,setErro]=useState("");
 useEffect(()=>{let vivo=true;setLista([]);setErro("");aoMudar("");
 void supabase.rpc("mcp_agentes_enriquecimento",{p_loja:lojaId}).then(({data,error})=>{if(!vivo)return;if(error||!Array.isArray(data)){setErro("Agentes autorizados indisponíveis.");return;}setLista(data);},()=>{if(vivo)setErro("Agentes autorizados indisponíveis.");});
 return()=>{vivo=false};},[lojaId,aoMudar]);
 return <label>Agente MCP autorizado <select value={valor} disabled={desabilitado||!lista.length} onChange={e=>aoMudar(e.target.value)}><option value="">Selecione o agente</option>{lista.map(a=><option key={a.agente} value={a.agente}>{a.nome} · {a.agente.startsWith("oauth:")?"OAuth":"MCP"} · {a.agente.slice(-8)}</option>)}</select>{erro?<small role="alert">{erro}</small>:!lista.length?<small>Nenhum agente disponível.</small>:null}</label>;
}
