import {useRef,useState} from "react";
import {supabase} from "../supabase.ts";
import {chaveContexto,lerContexto,gravarContexto,apagarContexto,type ContextoRecuperavel,type TelaContexto} from "../lib/contextoRecuperavel.ts";
import {gravarNuvem,lerNuvem,payloadContexto,type RevisaoNuvem} from "../lib/contextoNuvem.ts";
function storage(){try{return window.localStorage}catch{return null}}
/** O pai é remontado por usuário/loja. Nenhuma credencial é persistida. */
export function useContextoMcpLocal(usuarioId:string|undefined,lojaId:string,tela:TelaContexto){
 const chave=chaveContexto(usuarioId,lojaId,tela);
 const [salvo,setSalvo]=useState(()=>lerContexto(storage(),chave));
 const [aviso,setAviso]=useState("");
 const [nuvem,setNuvem]=useState<RevisaoNuvem|null>(null);
 const [sincronizando,setSincronizando]=useState(false);
 const [avisoNuvem,setAvisoNuvem]=useState("");
 const trava=useRef(false);
 const rpc=(fn:string,args:Record<string,unknown>)=>supabase.rpc(fn,args);
 function salvar(dados:Omit<ContextoRecuperavel,"versao"|"salvoEm">){
  if(!chave)return;
  const c=gravarContexto(storage(),chave,dados);if(c){setSalvo(c);setAviso("")}else setAviso("Armazenamento local indisponível.");
 }
 function limpar(){if(apagarContexto(storage(),chave)){setSalvo(null);setAviso("Contexto local apagado.")}else setAviso("Não foi possível apagar o contexto local.")}
 async function sincronizar(acao:"consultar"|"receber"|"enviar"|"apagar"){
  if(!chave||trava.current)return;
  if(acao==="enviar"&&(!salvo||!nuvem))return;
  if(acao==="apagar"&&(!nuvem||!nuvem.contexto))return;
  if(acao==="enviar"&&nuvem?.contexto&&!window.confirm("Substituir a revisão "+nuvem.revisao+" na nuvem pelo contexto salvo neste aparelho?"))return;
  if(acao==="receber"&&salvo&&!window.confirm("Carregar o contexto da nuvem no lugar do contexto salvo neste aparelho?"))return;
  if(acao==="apagar"&&!window.confirm("Apagar o contexto compartilhado na nuvem? A fila e as autorizações não serão alteradas."))return;
  trava.current=true;setSincronizando(true);setAvisoNuvem("");
  try{
   const r=acao==="consultar"||acao==="receber"?await lerNuvem(rpc,lojaId,tela):await gravarNuvem(rpc,lojaId,tela,nuvem!.revisao,acao==="apagar"?null:salvo);
   if(!r.ok){
    setNuvem(null);
    setAvisoNuvem(r.motivo==="conflito"?"Conflito: outro dispositivo mudou a revisão. Seu contexto local foi preservado. Consulte a nuvem novamente antes de decidir.":"Nuvem indisponível ou acesso não confirmado. Seu contexto local foi preservado.");return;
   }
   setNuvem(r.valor);
   if(acao==="receber"){
    if(!r.valor.contexto){setAvisoNuvem("Nenhum contexto compartilhado válido.");return;}
    const c=gravarContexto(storage(),chave,payloadContexto(r.valor.contexto));
    if(!c){setAvisoNuvem("Não foi possível guardar a cópia neste navegador.");return;}
    setSalvo(c);setAvisoNuvem("Contexto recebido. Clique em Recuperar contexto para conferir os produtos e tarefas atuais. Nenhum envio MCP realizado.");
   }else if(acao==="enviar")setAvisoNuvem("Contexto sincronizado na revisão "+r.valor.revisao+". Abra o outro dispositivo e carregue da nuvem.");
   else if(acao==="apagar")setAvisoNuvem("Contexto da nuvem apagado. A cópia local permanece independente.");
   else setAvisoNuvem(r.valor.contexto?"Revisão "+r.valor.revisao+" disponível na nuvem.":"Nenhum contexto válido na nuvem.");
  }finally{trava.current=false;setSincronizando(false);}
 }
 return {habilitado:!!chave,salvo,aviso,salvar,limpar,nuvem,sincronizando,avisoNuvem,sincronizar};
}
export function ContextoMcpLocal({contexto,ocupado,aoRecuperar,aoSalvar,resultado}:{contexto:ReturnType<typeof useContextoMcpLocal>;ocupado:boolean;aoRecuperar:()=>void;aoSalvar:()=>void;resultado:string}){
 if(!contexto.habilitado)return null;
 const ocupadoLocal=ocupado||contexto.sincronizando;
 return <section className="ma-reconexao-mcp" aria-label="Contexto local de trabalho"><strong>MA DISPLAY · Contexto recuperável</strong><small>Seleção, pesquisa e ficha por usuário e loja, por até 7 dias de validade. A cópia local e a nuvem são independentes. Sem tokens, reservas ou reenvio automático.</small>
 <div className="ma-reconexao-acoes"><button type="button" className="sec" disabled={ocupadoLocal||!contexto.salvo} onClick={aoRecuperar}>Recuperar contexto</button><button type="button" className="sec" disabled={ocupadoLocal} onClick={aoSalvar}>Salvar contexto atual</button><button type="button" className="sec" disabled={ocupadoLocal||!contexto.salvo} onClick={contexto.limpar}>Apagar contexto salvo</button></div>
 {contexto.salvo&&<small>Último contexto local: {new Date(contexto.salvo.salvoEm).toLocaleString("pt-BR")} · {contexto.salvo.produtos.length} produto(s).</small>}
 <div className="ma-reconexao-cab"><strong>Sincronizar celular e notebook</strong><small>{contexto.nuvem?"Revisão conferida: "+contexto.nuvem.revisao:"Consulte a nuvem antes de enviar."}</small></div>
 <div className="ma-reconexao-acoes"><button type="button" className="sec" disabled={ocupadoLocal} onClick={()=>void contexto.sincronizar("consultar")}>Consultar nuvem</button><button type="button" className="sec" disabled={ocupadoLocal||!contexto.nuvem||!contexto.salvo} onClick={()=>void contexto.sincronizar("enviar")}>Enviar contexto salvo à nuvem</button><button type="button" className="sec" disabled={ocupadoLocal} onClick={()=>void contexto.sincronizar("receber")}>Carregar contexto da nuvem</button><button type="button" className="sec" disabled={ocupadoLocal||!contexto.nuvem?.contexto} onClick={()=>void contexto.sincronizar("apagar")}>Apagar contexto na nuvem</button></div>
 {contexto.avisoNuvem&&<p role="status">{contexto.avisoNuvem}</p>}
 {contexto.aviso&&<p role="status">{contexto.aviso}</p>}{resultado&&<p role="status">{resultado}</p>}</section>;
}
