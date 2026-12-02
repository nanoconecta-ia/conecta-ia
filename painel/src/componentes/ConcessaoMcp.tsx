import {useEffect,useRef,useState} from "react";
import {supabase} from "../supabase.ts";
import {SeletorAgenteMcp} from "./SeletorAgenteMcp.tsx";
type Alvo={produto_id:string;tarefa_id:string;sku:string;nome:string|null;bling_id:string;tipo:string;aviso_historico_bling?:string|null};
type Recusa={produto_id:string;motivo:string};
type Previa={tarefas:Alvo[];ignoradas:Recusa[];chave:string};
type Concessao={id:string;agente:string;escopo:string;campos:string[];limite_dia:number;valido_ate:string;revogado_em:string|null;tarefas:number};
const CAMPOS=[["campo:peso_kg","Peso"],["campo:dimensoes","Dimensões"],["campo:marca_peca","Marca da peça"],["campo:categoria_sugerida","Categoria sugerida"],["codigo:oem","OEM candidato (pendente de aprovação)"],["codigo:fabricante","Código fabricante"],["codigo:cruzado","Cruzados (exige OEM)"],["aplicacao:individual","Aplicação individual (fonte primária)"],["bula:especificacoes","Especificações da bula"],["campo:descricao_curta","Descrição curta fundamentada"],["campo:descricao_longa","Descrição longa fundamentada"],["seo:catalogo","SEO de catálogo (fatos aprovados)"]] as const;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function ConcessaoMcp({lojaId,ids,desabilitado=false,aoConfirmar}:{lojaId:string;ids:readonly string[];desabilitado?:boolean;aoConfirmar?:()=>void}){
 const [agente,setAgente]=useState(""),[campos,setCampos]=useState<string[]>([]),[minutos,setMinutos]=useState(15),[limite,setLimite]=useState(5);
 const [previa,setPrevia]=useState<Previa|null>(null),[lista,setLista]=useState<Concessao[]|null>(null),[ocupado,setOcupado]=useState(false),[msg,setMsg]=useState("");
 const chave=JSON.stringify([lojaId,agente,[...ids].sort(),campos,minutos,limite]);
 const atual=useRef(chave);atual.current=chave;const emCurso=useRef(false);
 useEffect(()=>{setPrevia(null);},[chave]);
 useEffect(()=>{setLista(null);setMsg("");},[lojaId]);
 async function chamada(body:Record<string,unknown>){const r=await supabase.functions.invoke("mcp-concessoes",{body:{loja_id:lojaId,...body}});if(r.error||r.data?.ok!==true)throw Error("Operação não confirmada");return r.data;}
 async function acao(fn:()=>Promise<void>){if(emCurso.current||desabilitado)return;emCurso.current=true;setOcupado(true);setMsg("");try{await fn();}catch{setPrevia(null);setMsg("Operação não confirmada. Atualize concessões antes de repetir. Nenhuma execução presumida.");}finally{emCurso.current=false;setOcupado(false);}}
 async function listar(){const r=await chamada({acao:"listar"});if(!Array.isArray(r.concessoes))throw Error("lista");setLista(r.concessoes);}
 async function consultar(){const k=chave;const r=await chamada({acao:"previa",agente,produto_ids:[...ids]});if(atual.current!==k)return;if(!Array.isArray(r.tarefas)||!Array.isArray(r.ignoradas)||r.gravou!==false||r.tarefas.length>20||r.tarefas.some((a:Alvo)=>!uuid.test(a.tarefa_id)||!ids.includes(a.produto_id)))throw Error("prévia");setPrevia({tarefas:r.tarefas,ignoradas:r.ignoradas,chave:k});}
 async function confirmar(){if(!previa||previa.chave!==atual.current||!previa.tarefas.length||previa.tarefas.length>limite)return;
 const r=await chamada({acao:"confirmar",agente,tarefas:previa.tarefas,campos,limite_dia:limite,minutos,confirmar:true});
 if(!uuid.test(r.concessao_id))throw Error("concessão");setPrevia(null);setMsg("Concessão registrada. O agente ainda precisa reivindicar a tarefa. Nada foi enriquecido automaticamente.");await listar();aoConfirmar?.();}
 const pronto=!!agente&&ids.length>=1&&ids.length<=20&&campos.length>0&&limite>=1&&limite<=100&&!ocupado&&!desabilitado;
 return <section className="catalogo-enriquecer" aria-label="Concessões do lojista ao Porteiro">
 <h3>PORTARIA MCP · Autorizar pesquisa e propostas</h3>
 <p>Seleção explícita de 1 a 20 produtos. Validade curta e revogação manual. Identidade viva no Bling; nenhuma escrita no ERP.</p>
 <SeletorAgenteMcp lojaId={lojaId} valor={agente} aoMudar={setAgente} desabilitado={ocupado||desabilitado}/>
 <fieldset disabled={ocupado||desabilitado}><legend>Campos permitidos</legend>{CAMPOS.map(([c,n])=><label key={c}><input type="checkbox" checked={campos.includes(c)} onChange={e=>setCampos(a=>e.target.checked?[...a,c]:a.filter(x=>x!==c))}/>{n}</label>)}</fieldset>
 <div className="linha"><label>Validade<select value={minutos} disabled={ocupado||desabilitado} onChange={e=>setMinutos(Number(e.target.value))}>{[15,30,60].map(n=><option key={n} value={n}>{n} minutos</option>)}</select></label>
 <label>Limite de produtos por dia<input type="number" min={1} max={100} value={limite} disabled={ocupado||desabilitado} onChange={e=>setLimite(Number(e.target.value))}/></label></div>
 <p>{ids.length} selecionado(s). {ids.length>20?"Reduza para até vinte.":""}</p>
 <button type="button" disabled={!pronto} onClick={()=>void acao(consultar)}>Conferir lista exata antes de autorizar</button>
 {previa&&previa.chave===chave&&<section aria-label="Prévia de autorização MCP"><h4>Prévia · nenhuma autorização criada</h4>
 <div className="rolagem"><table><thead><tr><th>SKU / nome</th><th>Tipo</th><th>Tarefa / produto</th></tr></thead><tbody>{previa.tarefas.map(a=><tr key={a.tarefa_id}><td>{a.sku}<br/>{a.nome}{a.aviso_historico_bling&&<p role="alert">{a.aviso_historico_bling}</p>}</td><td>{a.tipo}</td><td><small>{a.tarefa_id}<br/>{a.produto_id}</small></td></tr>)}</tbody></table></div>
 {previa.ignoradas.map(a=><p key={a.produto_id}>{a.produto_id}: {a.motivo}</p>)}
 <button type="button" disabled={!pronto||!previa.tarefas.length||previa.tarefas.length>limite} onClick={()=>void acao(confirmar)}>Autorizar exatamente {previa.tarefas.length} tarefa(s) · {minutos} min</button></section>}
 <button className="sec" type="button" disabled={ocupado||desabilitado} onClick={()=>void acao(listar)}>Consultar minhas concessões</button>
 {lista?.map(g=><article key={g.id}><strong>{g.agente.slice(0,6)} · {g.agente.slice(-8)} · {g.tarefas} tarefa(s)</strong><p>{g.revogado_em?"Revogada":Date.parse(g.valido_ate)<=Date.now()?"Expirada":"Válida até "+new Date(g.valido_ate).toLocaleString("pt-BR")} · {g.campos.join(", ")}</p>{!g.revogado_em&&Date.parse(g.valido_ate)>Date.now()&&<button className="perigo" disabled={ocupado||desabilitado} onClick={()=>{if(window.confirm("Revogar esta concessão? Novas propostas serão bloqueadas."))void acao(async()=>{await chamada({acao:"revogar",concessao_id:g.id,confirmar:true});setPrevia(null);setMsg("Revogação confirmada.");await listar();aoConfirmar?.();});}}>Revogar concessão</button>}</article>)}
 {msg&&<p role="status">{msg}</p>}
 </section>;
}
