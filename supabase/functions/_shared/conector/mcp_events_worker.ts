// Consumidor da outbox de transporte. Nenhuma chamada a LLM, publicação ou alteração no ERP.
import {criarEvento,entregarEvento,type PortaEventos,type PrincipalEventos} from "./mcp_events.ts";
type Cliente={from(t:string):any};
type Entrega={id:string;assinatura_id:string;loja_id:string;tarefa_id:string;ocorreu_em:string;estado:string;tentativas:number;proxima_em:string;lease_ate:string|null};
const tabela="mcp_eventos_entregas",COLS="id,assinatura_id,loja_id,tarefa_id,ocorreu_em,estado,tentativas,proxima_em,lease_ate",MAX=5;
function lista<T>(r:{data:unknown;error:unknown}):T[]{if(r.error||!Array.isArray(r.data))throw Error("outbox indisponível");return r.data as T[];}
export function proximaTentativa(tentativa:number,agora:number):string{
 return new Date(agora+Math.min(15*60_000,30_000*2**Math.max(0,tentativa-1))).toISOString();
}
export async function processarEventosMcp(c:Cliente,p:PortaEventos,limite=10){
 if(!Number.isInteger(limite)||limite<1||limite>20)throw Error("lote de entrega inválido");
 const now=p.agora(),iso=new Date(now).toISOString(),dono=crypto.randomUUID();
 const vencidas=lista<Entrega>(await c.from(tabela).select(COLS).eq("estado","enviando").lte("lease_ate",iso).gte("tentativas",MAX).limit(limite));
 for(const t of vencidas)lista(await c.from(tabela).update({estado:"falhou",lease_por:null,lease_ate:null,atualizado_em:iso}).eq("id",t.id).eq("loja_id",t.loja_id).eq("estado","enviando").eq("tentativas",t.tentativas).lte("lease_ate",iso).select("id"));
 const tarefas=lista<Entrega>(await c.from(tabela).select(COLS).or("and(estado.eq.pendente,proxima_em.lte."+iso+"),and(estado.eq.enviando,lease_ate.lte."+iso+")").lt("tentativas",MAX).order("proxima_em").order("id").limit(limite));
 const resultado={recebidos:0,encerrados:0,repetir:0,falhas:0};
 for(const t of tarefas){
  const inicio=p.agora(),inicioIso=new Date(inicio).toISOString();
  let q=c.from(tabela).update({estado:"enviando",tentativas:t.tentativas+1,lease_por:dono,lease_ate:new Date(inicio+60_000).toISOString(),atualizado_em:inicioIso})
   .eq("id",t.id).eq("loja_id",t.loja_id).eq("estado",t.estado).eq("tentativas",t.tentativas);
  q=t.estado==="pendente"?q.lte("proxima_em",inicioIso):q.lte("lease_ate",inicioIso);
  if(lista(await q.select("id")).length!==1)continue;
  let estado:"recebido"|"encerrado"|"pendente"|"falhou"="pendente";
  try{
   const [a,f]=await Promise.all([
    c.from("mcp_eventos_assinaturas").select("id,loja_id,usuario_id,credencial").eq("loja_id",t.loja_id).eq("id",t.assinatura_id).maybeSingle(),
    c.from("enriquecimento_tarefas").select("id,tipo,status").eq("loja_id",t.loja_id).eq("id",t.tarefa_id).maybeSingle(),
   ]);
   if(a.error||f.error)throw Error("revalidação indisponível");
   if(!a.data||!f.data||f.data.status!=="na_fila"||!/^mcp:cadastro(?::[a-z0-9-]{1,80})?$/.test(f.data.tipo))estado="encerrado";
   else{
    const principal:PrincipalEventos={loja:t.loja_id,usuario:a.data.usuario_id,credencial:a.data.credencial};
    const evento=await criarEvento(t.tarefa_id,Date.parse(t.ocorreu_em));
    const r=await entregarEvento(p,t.assinatura_id,principal,evento);
    estado=r.estado==="recebido"?"recebido":r.estado==="encerrar"?"encerrado":"pendente";
   }
  }catch{/* retry limitado, sem log de URL ou segredo */}
  if(estado==="pendente"&&t.tentativas+1>=MAX)estado="falhou";
  const fim=p.agora();
  const gravada=lista(await c.from(tabela).update({estado,lease_por:null,lease_ate:null,proxima_em:proximaTentativa(t.tentativas+1,fim),atualizado_em:new Date(fim).toISOString()})
   .eq("id",t.id).eq("loja_id",t.loja_id).eq("estado","enviando").eq("lease_por",dono).eq("tentativas",t.tentativas+1).gt("lease_ate",new Date(fim).toISOString()).select("id"));
  if(gravada.length!==1)continue; // novo worker pode ter assumido: não declarar confirmação.
  if(estado==="recebido")resultado.recebidos++;else if(estado==="encerrado")resultado.encerrados++;else if(estado==="falhou")resultado.falhas++;else resultado.repetir++;
 }
 return resultado;
}
