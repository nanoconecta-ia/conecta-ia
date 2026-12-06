import { SeletorAgenteMcp } from "./SeletorAgenteMcp.tsx";
import { verificarAgenteMcp } from "../lib/reconexaoMcp.ts";
import { useEffect, useRef, useState } from "react";
import { CAMPOS_CONCESSAO } from "../../../supabase/functions/_shared/agente/concessoes_mcp.ts";
import { IconeMA } from "./IconeMA.tsx";
import { supabase } from "../supabase.ts";
import type { Loja } from "../lib/dados.ts";
import type { EscopoCatalogo } from "../../../supabase/functions/_shared/agente/catalogo_lotes.ts";

type AlvoMcp = {produto_id:string;tarefa_id:string;sku:string;nome:string|null;bling_id:string;tipo:string};
type PreviaMcp = {tarefas:AlvoMcp[];ignoradas:{produto_id:string;motivo:string}[]};
type ConcessaoMcp = {id:string;agente:string;campos:string[];limite_dia:number;valido_ate:string;revogado_em:string|null;tarefas:number;consumo_dia?:number;dia_consumo?:string;credencial_vigente?:boolean};
const ROTULOS_MCP: Record<string,string> = {"campo:peso_kg":"Peso","campo:dimensoes":"Dimensões","campo:marca_peca":"Marca","campo:categoria_sugerida":"Categoria sugerida","campo:descricao_curta":"Descrição curta","campo:descricao_longa":"Descrição longa","codigo:oem":"Código OEM","codigo:fabricante":"Código fabricante","codigo:cruzado":"Referências cruzadas","aplicacao:individual":"Aplicação individual","bula:especificacoes":"Especificações","imagem:url":"URL da imagem","midia:foto":"Fotografia","midia:banner":"Banner","bula:rascunho":"Bula em revisão"};

interface Resumo {
  escopo: EscopoCatalogo; consultados: number; ativos_elegiveis: number;
  inativos_excluidos: number; pausados: number; nao_localizados: number;
  entrariam_na_fila: number; ja_na_fila: number; sem_receita: number; sem_tipo: number;
}
interface Relatorio {
  resumo: Resumo; gravou: boolean; criadas?: number; restantes?: number;
  aviso?: string; limite_por_lote: number;
}
const nomeEscopo = (e: EscopoCatalogo) => e === "selecionados" ? "selecionados" : "todos os ativos";

export function EnriquecerCatalogo({
  loja, idsSelecionados, abertura=0, individual=false, aoOcupado,
}: { loja: Loja; idsSelecionados: readonly string[]; abertura?:number; individual?:boolean; aoOcupado?:(v:boolean)=>void }) {
  const [agenteMcp,setAgenteMcp]=useState("");
  const [previaMcp,setPreviaMcp]=useState<PreviaMcp|null>(null);
  const [camposMcp,setCamposMcp]=useState<string[]>([]);
  const [minutosMcp,setMinutosMcp]=useState(15);
  const [cotaMcp,setCotaMcp]=useState(individual?1:10);
  const [concessoes,setConcessoes]=useState<ConcessaoMcp[]|null>(null);
  const [revogarId,setRevogarId]=useState<string|null>(null);
  const pedidoMcp=useRef(0);
  const chaveMcp=useRef("");
  chaveMcp.current=JSON.stringify([loja.id,agenteMcp,idsSelecionados]);

  const [aberto, setAberto] = useState(abertura>0);
  const [escopo, setEscopo] = useState<EscopoCatalogo>("selecionados");
  const [limite, setLimite] = useState(individual?1:10);
  const [previa, setPrevia] = useState<Relatorio | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const chaveSelecao = idsSelecionados.join("|");
  useEffect(()=>{if(abertura)setAberto(true);},[abertura]);
  useEffect(()=>{aoOcupado?.(ocupado);},[aoOcupado,ocupado]);
  useEffect(() => {
    setPrevia(null); setErro(""); setMensagem("");
  }, [loja.id,escopo,limite,chaveSelecao]);
  useEffect(()=>{pedidoMcp.current++;setPreviaMcp(null);setRevogarId(null);},[loja.id,agenteMcp,escopo,limite,chaveSelecao]);
  useEffect(()=>{setConcessoes(null);setCamposMcp([]);},[loja.id]);

  async function consultar(confirmar: boolean) {
    if(ocupado||(individual&&(escopo!=="selecionados"||idsSelecionados.length!==1)))return;
    setOcupado(true);setErro("");setMensagem("");
    try {
      const body = {
        loja_id: loja.id,
        acao: confirmar ? "enfileirar" : "relatorio",
        escopo, produto_ids: escopo === "selecionados" ? [...idsSelecionados] : [],
        confirmar, limite,
      };
      const { data, error } = await supabase.functions.invoke("enriquecimento-fila", { body });
      if (error || data?.erro) {
        const texto = typeof data?.erro === "string" ? data.erro : "Não foi possível consultar a fila. Confira a conexão e o acesso de administrador.";
        setErro(texto);setPrevia(null);return;
      }
      if (!data?.resumo || typeof data.resumo.entrariam_na_fila !== "number") {
        setErro("O servidor não retornou a prévia esperada. Nenhuma ação foi presumida.");
        return;
      }
      if (confirmar) {
        setMensagem(data.gravou
          ? `${data.criadas ?? 0} tarefa(s) criada(s) na fila. O Nano ainda precisa executá-las; nenhuma aplicação foi aprovada.`
          : data.aviso ?? "Nenhuma tarefa criada.");
        setPrevia(null); // exige consulta renovada antes de outro lote
      } else setPrevia(data as Relatorio);
    } catch {
      setErro("Falha de comunicação com o servidor. Nenhum cadastro foi considerado enriquecido.");
      setPrevia(null);
    } finally { setOcupado(false); }
  }

  async function invocarMcp(body:Record<string,unknown>){
    const {data,error}=await supabase.functions.invoke("enriquecimento-fila",{body:{...body,loja_id:loja.id}});
    if(error||data?.erro||data?.ok!==true)throw Error(typeof data?.erro==="string"?data.erro:"Operação não confirmada. Consulte o histórico antes de repetir.");
    return data;
  }
  async function carregarConcessoes(){
    const data=await invocarMcp({acao:"concessao_listar"});
    if(!Array.isArray(data.concessoes))throw Error("Histórico não confirmado.");
    setConcessoes(data.concessoes);
  }
  async function solicitarMcp(confirmar=false){
    const ids=[...idsSelecionados];
    if(escopo!=="selecionados"||!ids.length||ids.length>20||ocupado||!agenteMcp||(individual&&ids.length!==1))return;
    if(confirmar&&(!previaMcp?.tarefas.length||!camposMcp.length||cotaMcp<previaMcp.tarefas.length))return;
    const pedido=++pedidoMcp.current,chave=chaveMcp.current;
    setOcupado(true);setErro("");setMensagem("");
    try{
      if(!await verificarAgenteMcp(()=>supabase.rpc("mcp_agentes_enriquecimento",{p_loja:loja.id}),agenteMcp)){
        setAgenteMcp("");setPreviaMcp(null);setErro("Agente indisponível. Reconecte e revise o consentimento.");return;
      }
      if(pedido!==pedidoMcp.current||chave!==chaveMcp.current)return;
      if(confirmar){
        const data=await invocarMcp({acao:"concessao_confirmar",agente_mcp:agenteMcp,previa:previaMcp!.tarefas,campos:camposMcp,limite_dia:cotaMcp,minutos:minutosMcp,confirmar:true});
        if(!data.concessao_id||!data.valido_ate)throw Error("Consentimento não confirmado.");
        setPreviaMcp(null);
        setMensagem("Concessão registrada. Aguardando o agente externo; nenhuma proposta foi aprovada.");
        await carregarConcessoes();
      }else{
        const data=await invocarMcp({acao:"concessao_previa",agente_mcp:agenteMcp,produto_ids:ids});
        if(!Array.isArray(data.tarefas)||!Array.isArray(data.ignoradas))throw Error("Prévia não confirmada.");
        if(pedido===pedidoMcp.current&&chave===chaveMcp.current){setPreviaMcp({tarefas:data.tarefas,ignoradas:data.ignoradas});setCotaMcp(Math.max(1,data.tarefas.length));setCamposMcp([]);}
      }
    }catch(e){setPreviaMcp(null);setErro(e instanceof Error?e.message:"Falha de comunicação. Consulte o histórico.");}
    finally{setOcupado(false);}
  }
  async function historicoMcp(revogar?:string){
    if(ocupado)return;
    setOcupado(true);setErro("");setMensagem("");
    try{
      if(revogar){await invocarMcp({acao:"concessao_revogar",concessao_id:revogar,confirmar:true});setRevogarId(null);setPreviaMcp(null);setMensagem("Concessão revogada. Histórico preservado.");}
      await carregarConcessoes();
    }catch(e){setErro(e instanceof Error?e.message:"Histórico indisponível.");}
    finally{setOcupado(false);}
  }
  return <section className="catalogo-enriquecer" aria-label="Enriquecimento técnico com aprovação do Nano">
    <div className="catalogo-enriquecer-topo">
      <div>
        <strong className="ma-enriquecer-titulo">{loja.slug==="mobis"?<IconeMA id="raiz.engineering" tamanho={32} variante="aco"/>:<span aria-hidden="true">✦</span>} Enriquecer cadastro com Nano.IA</strong>
        <p>Primeiro identidade, OEM, descrições, taxonomia e aplicações. Imagens só depois, usando a ficha técnica como evidência. Nenhuma alteração automática no Bling.</p>
      </div>
      <button type="button" className="sec" disabled={ocupado} onClick={()=>setAberto(x=>!x)}
        aria-expanded={aberto}>{aberto?"Fechar controle":"Abrir enriquecimento"}</button>
    </div>
    {aberto && <div className="catalogo-enriquecer-corpo">
      <div role="group" aria-label="Escopo de enriquecimento" className="catalogo-enriquecer-opcoes">
        <label><input type="radio" checked={escopo==="selecionados"} onChange={()=>setEscopo("selecionados")}/>
          Selecionados ({idsSelecionados.length})</label>
        {!individual&&<label><input type="radio" checked={escopo==="todos_ativos"} onChange={()=>setEscopo("todos_ativos")}/>
          Todos os ativos da loja (não só os 100 carregados)</label>}
        <label>Máximo por confirmação
          <select value={limite} disabled={individual||ocupado} onChange={e=>setLimite(Number(e.target.value))}>
            <option value={1}>1 produto</option>
            <option value={10}>10 produtos</option>
            <option value={25}>25 produtos</option>
            <option value={50}>50 produtos</option>
          </select>
        </label>
      </div>
      <p className="catalogo-enriquecer-nota">Produtos excluídos, inativos ou com automação pausada não entram. A tarefa entra na fila como pesquisa pendente, não como informação aprovada. Controle o consumo do Firecrawl e do provedor de IA.</p>
      <button type="button" disabled={ocupado || (escopo==="selecionados" && idsSelecionados.length===0)}
        onClick={()=>void consultar(false)}>{ocupado?"Consultando…":`Conferir ${nomeEscopo(escopo)} antes de enviar`}</button>
      <SeletorAgenteMcp key={loja.id} lojaId={loja.id} valor={agenteMcp} aoMudar={setAgenteMcp} desabilitado={ocupado}/>
      <button type="button" disabled={ocupado||escopo!=="selecionados"||!idsSelecionados.length||idsSelecionados.length>20||!agenteMcp} onClick={()=>void solicitarMcp(false)}>Revisar concessão MCP (1 a 20 produtos)</button>
      {idsSelecionados.length>20&&<p role="alert">Divida a seleção MCP em lotes de até 20 produtos.</p>}
      <small>Prévia sem gravação. Após consentimento explícito, o agente pode reivindicar tarefas existentes. <a href="#/fila">Acompanhar tarefas</a></small>
      {previaMcp&&<section className="catalogo-enriquecer-previa" aria-label="Consentimento individual MCP">
        <h3>Revise a concessão — nenhuma tarefa criada</h3>
        <ul>{previaMcp.tarefas.map(p=><li key={p.tarefa_id}>{p.nome??p.sku} · SKU {p.sku} · Bling {p.bling_id}</li>)}</ul>
        {previaMcp.ignoradas.length>0&&<p role="alert">{previaMcp.ignoradas.length} produto(s) recusado(s). Apenas os produtos acima poderão ser autorizados.</p>}
        <fieldset disabled={ocupado}><legend>Campos autorizados (nenhum pré-selecionado)</legend>
          {CAMPOS_CONCESSAO.map(c=><label key={c} style={{display:"block"}}><input type="checkbox" checked={camposMcp.includes(c)} onChange={e=>setCamposMcp(v=>e.target.checked?[...v,c]:v.filter(x=>x!==c))}/> {ROTULOS_MCP[c]}</label>)}
        </fieldset>
        <label>Validade <select disabled={ocupado} value={minutosMcp} onChange={e=>setMinutosMcp(Number(e.target.value))}>{[15,30,60].map(n=><option key={n} value={n}>{n} minutos</option>)}</select></label>
        <label>Limite diário de produtos <input type="number" min={Math.max(1,previaMcp.tarefas.length)} max={100} disabled={ocupado} value={cotaMcp} onChange={e=>setCotaMcp(Number(e.target.value))}/></label>
        <p>Somente pesquisa e propostas a confirmar. Sem alteração de preço, estoque, custo, fornecedor, Bling ou publicação.</p>
        <button type="button" disabled={ocupado||!previaMcp.tarefas.length||!camposMcp.length||!Number.isInteger(cotaMcp)||cotaMcp<previaMcp.tarefas.length||cotaMcp>100||!agenteMcp} onClick={()=>void solicitarMcp(true)}>Confirmar concessão explicitamente</button>
      </section>}
      <button type="button" className="sec" disabled={ocupado} onClick={()=>void historicoMcp()}>Consultar concessões e histórico</button>
      {concessoes&&<section aria-label="Histórico de concessões"><h3>Concessões registradas</h3>{concessoes.length===0&&<p>Nenhuma concessão registrada.</p>}
        {concessoes.map(c=><div key={c.id} className="catalogo-enriquecer-previa"><strong>{c.agente} · {c.revogado_em?"Revogada":Date.parse(c.valido_ate)<=Date.now()?"Expirada":c.credencial_vigente===false?"Credencial indisponível":c.credencial_vigente===true?"Vigente":"Vigência da credencial não verificada"}</strong>
          <p>{c.tarefas} tarefa(s) · limite diário {c.limite_dia} · até {new Date(c.valido_ate).toLocaleString("pt-BR")}</p><p>{Number.isInteger(c.consumo_dia)&&typeof c.consumo_dia==="number"&&c.consumo_dia>=0&&typeof c.dia_consumo==="string"?`Consumo do agente em ${c.dia_consumo.split("-").reverse().join("/")}: ${c.consumo_dia} de ${c.limite_dia} produtos distintos · saldo de cota: ${Math.max(0,c.limite_dia-c.consumo_dia)}`:"Consumo diário não confirmado. Atualize o histórico."}</p><small>A cota considera todas as concessões do mesmo agente neste dia (horário de Brasília); não significa reserva disponível.</small><p>{c.campos.map(x=>ROTULOS_MCP[x]??x).join(", ")}</p>
          {!c.revogado_em&&Date.parse(c.valido_ate)>Date.now()&&(revogarId===c.id?<><p>Revogar bloqueia novas propostas e preserva evidências.</p><button type="button" disabled={ocupado} onClick={()=>void historicoMcp(c.id)}>Confirmar revogação</button><button type="button" className="sec" onClick={()=>setRevogarId(null)}>Cancelar</button></>:<button type="button" className="sec" disabled={ocupado} onClick={()=>setRevogarId(c.id)}>Revogar concessão</button>)}
        </div>)}</section>}
      {erro && <p role="alert" className="msg-erro">{erro}</p>}
      {mensagem && <p role="status" className="msg-ok">{mensagem}</p>}
      {previa && <div className="catalogo-enriquecer-previa" role="region" aria-label="Prévia das tarefas a enfileirar">
        <h3>Prévia — nenhuma tarefa foi criada</h3>
        <div className="catalogo-enriquecer-numeros">
          <span><b>{previa.resumo.ativos_elegiveis}</b> ativos e não pausados</span>
          <span><b>{previa.resumo.entrariam_na_fila}</b> aptos para enfileirar</span>
          <span><b>{previa.resumo.ja_na_fila}</b> já aguardam execução</span>
          <span><b>{previa.resumo.sem_receita+previa.resumo.sem_tipo}</b> sem receita/tipo</span>
        </div>
        <p>Excluídos/inativos: {previa.resumo.inativos_excluidos} · Pausados: {previa.resumo.pausados} · Não localizados: {previa.resumo.nao_localizados}.</p>
        <p>Até {Math.min(limite,previa.resumo.entrariam_na_fila)} tarefas no próximo lote. Produtos sem receita ficam pendentes de classificação, não recebem informações inventadas.</p>
        <button type="button" disabled={ocupado || previa.resumo.entrariam_na_fila===0}
          onClick={()=>void consultar(true)}>Confirmar envio à fila de pesquisa</button>
      </div>}
    </div>}
  </section>;
}
