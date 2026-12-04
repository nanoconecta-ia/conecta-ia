import {useState} from "react";
import type {DadosWorkspace} from "../lib/workspaceDados.ts";
import {montarRascunhoNano,rascunhoNanoValido,LIMITE_RASCUNHO_NANO} from "../lib/cadernoNano.ts";
export function CadernoNano({dados,aoPreparar}:{dados:DadosWorkspace|null;aoPreparar:(texto:string)=>void}){
 const [id,setId]=useState(""),[objetivo,setObjetivo]=useState(""),[evidencias,setEvidencias]=useState("");
 const item=dados?.produtos.find(p=>p.id===id)??null;
 const categoria=dados?.nos.find(n=>n.id===item?.taxonomia_no_id)?.nome??null;
 const texto=montarRascunhoNano(item,categoria,{objetivo,evidencias});
 return <section className="ma-caderno-nano" aria-label="Caderno de enriquecimento">
  <header><h2>Caderno de enriquecimento</h2><p>Organize uma solicitação técnica por produto antes de conversar com o Nano.</p></header>
  <label>Produto do espelho (até 100 registros)<select value={id} onChange={e=>setId(e.target.value)}>
   <option value="">Selecione o produto</option>{dados?.produtos.map(p=><option key={p.id} value={p.id}>{p.sku??"Sem SKU"} · {p.nome??"A conferir"}</option>)}
  </select></label>
  {item&&<dl className="ma-caderno-identidade"><div><dt>SKU</dt><dd>{item.sku??"A confirmar"}</dd></div><div><dt>Taxonomia registrada</dt><dd>{categoria??"A confirmar"}</dd></div><div><dt>Marca</dt><dd>{item.marca??"A confirmar"}</dd></div></dl>}
  <label>O que você precisa investigar?<textarea rows={4} maxLength={300} value={objetivo} onChange={e=>setObjetivo(e.target.value)} placeholder="Ex.: conferir códigos OEM, gerações do motor e aplicações"/></label>
  <label>Fontes, observações e dúvidas<textarea rows={5} maxLength={400} value={evidencias} onChange={e=>setEvidencias(e.target.value)} placeholder="Cole referências técnicas e descreva o que ainda precisa ser confirmado."/></label>
  <details><summary>Conferir texto preparado ({texto.length}/{LIMITE_RASCUNHO_NANO})</summary><pre>{texto}</pre></details>
  <button type="button" disabled={!item||!rascunhoNanoValido(texto)} onClick={()=>aoPreparar(texto)}>Levar rascunho para a conversa</button>
  <small>Rascunho nesta tela, sem salvamento permanente. Não envia, não reivindica tarefas, não aprova nem publica. A elegibilidade é conferida pelo Porteiro quando a operação autorizada for solicitada.</small>
  {!rascunhoNanoValido(texto)&&<p role="status">Reduza as anotações para caber na caixa de conversa.</p>}
 </section>;
}