import { SeletorAgenteMcp } from "./SeletorAgenteMcp.tsx";
import { verificarAgenteMcp } from "../lib/reconexaoMcp.ts";
import { useEffect, useState } from "react";
import { IconeMA } from "./IconeMA.tsx";
import { supabase } from "../supabase.ts";
import type { Loja } from "../lib/dados.ts";
import type { EscopoCatalogo } from "../../../supabase/functions/_shared/agente/catalogo_lotes.ts";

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

  async function solicitarMcp() {
    const ids=[...idsSelecionados].slice(0,limite);
    if(escopo!=="selecionados"||!ids.length||ocupado||!agenteMcp||(individual&&idsSelecionados.length!==1))return;
    setOcupado(true);setErro("");setMensagem("");
    try {
      if(!await verificarAgenteMcp(()=>supabase.rpc("mcp_agentes_enriquecimento",{p_loja:loja.id}),agenteMcp)){
        setAgenteMcp("");setErro("Agente indisponível. Reconecte e selecione a autorização válida. Produtos selecionados preservados; nada foi reenviado.");return;
      }
      const {data,error}=await supabase.functions.invoke("enriquecimento-fila",{body:{loja_id:loja.id,acao:"enfileirar_mcp",escopo:"selecionados",produto_ids:ids,confirmar:true,agente_mcp:agenteMcp,limite}});
      if(error||data?.ok!==true||!Array.isArray(data.tarefas)||!Array.isArray(data.ignoradas)){setErro("Pedido MCP não confirmado. Confira a fila antes de repetir.");return;}
      setMensagem(data.tarefas.length+" produto(s) com solicitação persistente; "+data.ignoradas.length+" não elegível(is). Aguardando consumo do agente MCP.");
      setPrevia(null);
    } catch {setErro("Entrega não confirmada. Confira a fila antes de repetir.");}
    finally {setOcupado(false);}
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
      <button type="button" disabled={ocupado||escopo!=="selecionados"||!idsSelecionados.length||!agenteMcp} onClick={()=>void solicitarMcp()}>Enriquecer selecionados via plugin MCP (até {limite})</button>
      <small>Registra o clique para o agente externo reivindicar pela fila MCP. Não dispara uma conversa por conta própria. <a href="#/fila">Acompanhar tarefas</a></small>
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
