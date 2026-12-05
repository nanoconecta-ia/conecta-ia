/** Metadados de autorização, nunca credenciais. O servidor permanece a autoridade. */
export type AgenteMcp = { agente: string; nome: string };
type Consulta = () => PromiseLike<{ data: unknown; error: unknown }>;
const ID = /^(oauth|mcp):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function consultarAgentesMcp(consultar: Consulta): Promise<AgenteMcp[]> {
 const {data,error}=await consultar();
 if(error||!Array.isArray(data))throw new Error("Não foi possível verificar as autorizações.");
 const vistos=new Set<string>();
 for(const item of data){
  if(!item||typeof item.agente!=="string"||!ID.test(item.agente)||typeof item.nome!=="string"||!item.nome.trim()||vistos.has(item.agente))throw new Error("Resposta de autorização inválida.");
  vistos.add(item.agente);
 }
 return data.map(({agente,nome})=>({agente,nome}));
}
export const selecaoMcpValida=(lista:readonly AgenteMcp[],id:string)=>id&&lista.some(a=>a.agente===id)?id:"";
export async function verificarAgenteMcp(consultar:Consulta,id:string):Promise<boolean>{
 try{return !!selecaoMcpValida(await consultarAgentesMcp(consultar),id);}catch{return false;}
}
export function estadoReservaMcp(t:{status:string;lease_ate:string|null},agora=Date.now()){
 if(t.status!=="reivindicada")return t.status;
 const ate=t.lease_ate?Date.parse(t.lease_ate):NaN;
 return !Number.isFinite(ate)?"reserva_indeterminada":ate>agora?"reserva_ativa":"reserva_vencida";
}
export const podeEncerrarReservaMcp=(t:{status:string;lease_ate:string|null},agora=Date.now())=>{
 const estado=estadoReservaMcp(t,agora);return estado==="na_fila"||estado==="reserva_vencida";
};
/** Sessões OAuth distintas conservam identidade mesmo se os nomes declarados coincidirem. */
export const agentesOAuthUniversais=(lista:readonly AgenteMcp[])=>lista.filter(a=>a.agente.startsWith("oauth:"));
