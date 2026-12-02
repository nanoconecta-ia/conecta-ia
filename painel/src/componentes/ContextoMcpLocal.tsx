import {useState} from "react";
import {chaveContexto,lerContexto,gravarContexto,apagarContexto,type ContextoRecuperavel,type TelaContexto} from "../lib/contextoRecuperavel.ts";
function storage(){try{return window.localStorage}catch{return null}}
/** O pai é remontado por usuário/loja. Nenhuma credencial é persistida. */
export function useContextoMcpLocal(usuarioId:string|undefined,lojaId:string,tela:TelaContexto){
 const chave=chaveContexto(usuarioId,lojaId,tela);
 const [salvo,setSalvo]=useState(()=>lerContexto(storage(),chave));
 const [aviso,setAviso]=useState("");
 function salvar(dados:Omit<ContextoRecuperavel,"versao"|"salvoEm">){
  if(!chave)return;
  const c=gravarContexto(storage(),chave,dados);if(c){setSalvo(c);setAviso("")}else setAviso("Armazenamento local indisponível.");
 }
 function limpar(){if(apagarContexto(storage(),chave)){setSalvo(null);setAviso("Contexto local apagado.")}else setAviso("Não foi possível apagar o contexto local.")}
 return {habilitado:!!chave,salvo,aviso,salvar,limpar};
}
export function ContextoMcpLocal({contexto,ocupado,aoRecuperar,aoSalvar,resultado}:{contexto:ReturnType<typeof useContextoMcpLocal>;ocupado:boolean;aoRecuperar:()=>void;aoSalvar:()=>void;resultado:string}){
 if(!contexto.habilitado)return null;
 return <section className="ma-reconexao-mcp" aria-label="Contexto local de trabalho"><strong>MA DISPLAY · Contexto recuperável</strong><small>Seleção, pesquisa e ficha neste navegador, por usuário e loja, por até 7 dias. Sem tokens, reservas ou reenvio automático.</small>
 <div className="ma-reconexao-acoes"><button type="button" className="sec" disabled={ocupado||!contexto.salvo} onClick={aoRecuperar}>Recuperar contexto</button><button type="button" className="sec" disabled={ocupado} onClick={aoSalvar}>Salvar contexto atual</button><button type="button" className="sec" disabled={ocupado||!contexto.salvo} onClick={contexto.limpar}>Apagar contexto salvo</button></div>
 {contexto.salvo&&<small>Último contexto: {new Date(contexto.salvo.salvoEm).toLocaleString("pt-BR")} · {contexto.salvo.produtos.length} produto(s).</small>}
 {(resultado||contexto.aviso)&&<p role="status">{resultado||contexto.aviso}</p>}</section>;
}
