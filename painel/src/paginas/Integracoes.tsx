import { GuiaProvedorFaixa } from "../componentes/GuiaProvedor.tsx";
import { GUIAS } from "../lib/guiaProvedores.ts";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../supabase.ts";
import type { Loja } from "../lib/dados.ts";
import { GoogleDrive } from "../componentes/GoogleDrive.tsx";
import { AVISO_FREE, CONFIRMACAO_FREE, exigeConfirmacao, MODOS_FREE, modoDaChave, type ModoFree } from "../lib/modoFree.ts";

async function mensagem(error: unknown, padrao: string) {
  try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) return String(j.erro); } catch { /* mantém o padrão */ }
  return padrao;
}

type Chave = { provedor: string; ativa: boolean; principal: boolean; final_chave: string | null; modelo: string | null; base_url: string | null; limite_mensal_tokens: number | null; tokens_mes: number; ultimo_uso_em: string | null; failover?: boolean };

const PROVEDORES = [
  { id: "claude", nome: "Claude", aviso: "Pago por uso; crie a chave no console do provedor.", modelo: "claude-sonnet-5-5", precisaEndereco: false },
  { id: "gemini", nome: "Gemini (Google AI Studio)", aviso: "Há plano gratuito, mas no gratuito o Google pode usar o conteúdo enviado para melhorar os produtos dele. O agente não envia custo nem fornecedor, só dados de catálogo.", modelo: "gemini-2.5-flash", precisaEndereco: false },
  { id: "openai", nome: "GPT direto (OpenAI oficial)", aviso: "Conexão direta à API da OpenAI, independente do ChatGPT Plus e do Groq. Requer chave API própria e possui custo por tokens. Para o piloto: GPT-6 Luna (mais econômico). As ferramentas só leem e propõem; gravação no Bling exige aprovação separada.", modelo: "gpt-6-luna", precisaEndereco: false },
  { id: "compativel_openai", nome: "Llama ou outro modelo compatível com OpenAI", aviso: "Para atuar como reserva do OpenRouter neste piloto, use Groq (https://api.groq.com/openai/v1) ou Cerebras (https://api.cerebras.ai/v1), com modelo e chave próprios, limite mensal de 1.000 a 50.000 tokens e plano sem cobrança. Outros servidores podem funcionar manualmente, mas não entram na contingência. A autorização por sessão fica no chat do Nano.", modelo: "", precisaEndereco: true },
  { id: "openrouter_free", nome: "Gratuito (OpenRouter)", aviso: AVISO_FREE, modelo: "openrouter/free", precisaEndereco: false },
] as const;
type Plugin = { id: string; nome: string; tipo: string; url: string | null; capacidades: string[]; risco: string; ativo: boolean; ultimo_teste_ok: boolean | null; ultimo_teste_em: string | null };

const CAPACIDADES: [string, string][] = [
  ["consultar_catalogo", "Consultar catálogo"], ["consultar_bling", "Consultar Bling"], ["enriquecer", "Enriquecer produto"],
  ["imagem", "Imagens"], ["taxonomia", "Taxonomia"], ["buscar_web", "Buscar na web"],
];
/** Condição para o botão de ativação. A validação definitiva também ocorre no servidor. */
const podeAtivar = (p: Plugin) => p.tipo === "api" && p.risco === "LOW" && p.ultimo_teste_ok === true && !!p.url && p.capacidades.length > 0;
const TIPOS: [string, string, string][] = [
  ["api", "API (SDK v1)", "Há um adaptador SDK v1 com teste e bloqueio por risco. O chat do Nano ainda não carrega os plugins cadastrados automaticamente: não confunda ativação com execução homologada."],
  ["mcp", "MCP (servidor externo)", "Somente cadastro e planejamento. O Nano ainda NÃO consome servidores MCP cadastrados aqui: sem teste nem execução nativa."],
  ["llm", "Modelo de IA próprio", "Cadastro pronto; execução pelo agente ainda não implementada."],
  ["plugin_pull", "Plugin que busca tarefas na fila", "Somente cadastro: a execução deste tipo pelo Nano ainda NÃO está implementada nesta tela."],
];

export function Integracoes({ loja }: { loja: Loja }) {
  return import.meta.env.VITE_NANO_MCP_ONLY === "1" ? <section className="cartao"><h1>Conexões Nano MCP</h1><p>Modo MCP_ONLY: não há provedores internos nem contingência de inferência. Autorize o cliente externo por OAuth; o Porteiro valida cada tarefa.</p><a href="#/estudio">Abrir Estúdio do Nano →</a></section> : <IntegracoesLegado key={loja.id} loja={loja}/>;
}
function IntegracoesLegado({ loja }: { loja: Loja }) {
  const [chaves, setChaves] = useState<Record<string, Chave>>({});
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [campos, setCampos] = useState<Record<string, { chave: string; modelo: string; limite: string; base: string }>>({});
  const [novo, setNovo] = useState(false);
  const [busca, setBusca] = useState<{ ativa: boolean } | null>(null);
  const [buscaChave, setBuscaChave] = useState(""); const [buscaCx, setBuscaCx] = useState(""); const [editandoBusca, setEditandoBusca] = useState(false);
  const [fc, setFc] = useState<{ ativa: boolean; final_chave: string | null; limite_mensal: number | null; buscas_mes: number } | null>(null);
  const [fcChave, setFcChave] = useState(""); const [fcLimite, setFcLimite] = useState("300"); const [editandoFc, setEditandoFc] = useState(false);
  const [f, setF] = useState({ nome: "", tipo: "api", url: "", credencial: "", risco: "LOW", caps: [] as string[] });

  const carregar = () => {
    const colunas = "provedor, ativa, principal, final_chave, modelo, base_url, limite_mensal_tokens, tokens_mes, ultimo_uso_em";
    // `failover` só existe depois da migração do provedor gratuito: sem ela, lista como antes.
    supabase.from("loja_chaves_ia").select(`${colunas}, failover`).eq("loja_id", loja.id)
      .then(async (r) => (r.error ? await supabase.from("loja_chaves_ia").select(colunas).eq("loja_id", loja.id) : r))
      // o gratuito DESLIGADO continua aparecendo (a chave cifrada é mantida); os demais só quando ativos
      .then(({ data }) => setChaves(Object.fromEntries(((data ?? []) as Chave[]).filter((c) => c.ativa || (c.provedor === "openrouter_free" && c.final_chave)).map((c) => [c.provedor, c]))));
    supabase.from("loja_plugins").select("id, nome, tipo, url, capacidades, risco, ativo, ultimo_teste_ok, ultimo_teste_em").eq("loja_id", loja.id).order("criado_em")
      .then(({ data }) => setPlugins((data ?? []) as Plugin[]));
    supabase.from("loja_busca_imagem").select("ativa").eq("loja_id", loja.id).maybeSingle()
      .then(({ data }) => setBusca((data as { ativa: boolean } | null)?.ativa ? (data as { ativa: boolean }) : null));
    supabase.from("loja_busca_firecrawl").select("ativa, final_chave, limite_mensal, buscas_mes").eq("loja_id", loja.id).maybeSingle()
      .then(({ data }) => setFc((data as { ativa: boolean; final_chave: string | null; limite_mensal: number | null; buscas_mes: number } | null)?.ativa ? (data as { ativa: boolean; final_chave: string | null; limite_mensal: number | null; buscas_mes: number }) : null));
  };
  useEffect(carregar, [loja.id]);

  async function chamar(corpo: Record<string, unknown>, sucesso: string): Promise<{ ok?: boolean; erro?: string } | null> {
    setOcupado(true); setMsg(null);
    const { data, error } = await supabase.functions.invoke("ia-config", { body: { loja_id: loja.id, ...corpo } });
    setOcupado(false);
    if (error) { setMsg({ ok: false, texto: await mensagem(error, "Não foi possível concluir.") }); return null; }
    const r = data as { ok?: boolean; erro?: string; mensagem?: string };
    setMsg({ ok: r.ok !== false, texto: r.ok === false ? (r.erro ?? r.mensagem ?? "Falhou.") : (r.mensagem ?? sucesso) });
    carregar();
    return r;
  }

  async function mudarModoFree(para: ModoFree) {
    if (exigeConfirmacao(modoDaChave(chaves.openrouter_free), para) && !confirm(CONFIRMACAO_FREE)) return;
    await chamar({ acao: "definir_modo_free", modo: para }, para === "desligado" ? "Modelo gratuito desligado (a chave continua guardada)." : para === "manual" ? "Modelo gratuito ligado: escolha-o na lista de modelos do chat." : "Modo automático ligado: se o Gemini falhar, o Nano troca para o gratuito.");
  }
  const campo = (id: string) => campos[id] ?? { chave: "", modelo: "", limite: "", base: "" };
  const mudar = (id: string, p: Partial<{ chave: string; modelo: string; limite: string; base: string }>) => setCampos((c) => ({ ...c, [id]: { ...campo(id), ...p } }));
  async function salvarChave(e: FormEvent, id: string) {
    e.preventDefault();
    const v = campo(id);
    const r = await chamar({ acao: "salvar_chave", provedor: id, chave: v.chave, modelo: v.modelo || undefined, base_url: v.base || undefined, limite_mensal_tokens: v.limite || null }, "Chave salva. Toque em Testar chave.");
    if (r?.ok) { setCampos((c) => ({ ...c, [id]: { chave: "", modelo: "", limite: "", base: "" } })); setAbertos((x) => ({ ...x, [id]: false })); } // a chave nunca fica na tela nem no navegador
  }
  async function salvarPlugin(e: FormEvent) {
    e.preventDefault();
    const r = await chamar({ acao: "salvar_plugin", nome: f.nome, tipo: f.tipo, url: f.url, credencial: f.credencial, risco: f.risco, capacidades: f.caps }, "Plugin salvo. Teste a conexão antes de ativar.");
    if (r?.ok) { setF({ nome: "", tipo: "api", url: "", credencial: "", risco: "LOW", caps: [] }); setNovo(false); }
  }
  const alternar = (c: string) => setF((x) => ({ ...x, caps: x.caps.includes(c) ? x.caps.filter((y) => y !== c) : [...x.caps, c] }));
  async function salvarFirecrawl(e: FormEvent) {
    e.preventDefault();
    const r = await chamar({ acao: "salvar_busca_firecrawl", chave: fcChave, limite_mensal: fcLimite || null }, "Chave reconhecida pelo Firecrawl e guardada. A busca na web já está ativa.");
    if (r?.ok) { setFcChave(""); setEditandoFc(false); } // a chave nunca fica na tela nem no navegador
  }
  async function salvarBusca(e: FormEvent) {
    e.preventDefault();
    const r = await chamar({ acao: "salvar_busca_imagem", chave: buscaChave, cx: buscaCx }, "Busca de imagens ativada.");
    if (r?.ok) { setBuscaChave(""); setBuscaCx(""); setEditandoBusca(false); }
  }
  
  return (
    <div className="cartao">
      <h1>Integrações de IA</h1>
      <p className="suave">A chave e as credenciais são cifradas no servidor e nunca voltam para a tela. O agente só lê e propõe; quem aprova é você, na fila.</p>
      {msg && <p className={msg.ok ? "msg-ok" : "msg-erro"}>{msg.texto}</p>}

      <GoogleDrive loja={loja} />

      <h2>Provedores de IA</h2>
      <p className="suave">Cadastre a chave de cada provedor no servidor. A contingência não ocorre por falta ou recusa de chave: só tenta uma reserva aprovada diante de falhas transitórias, com consentimento explícito no Nano. A disponibilidade depende da cota real do provedor; nenhum modelo gratuito é ilimitado.</p>
      {PROVEDORES.map((pv) => {
        const k = chaves[pv.id]; const v = campo(pv.id); const aberto = !k || abertos[pv.id];
        const pct = k?.limite_mensal_tokens ? Math.min(100, Math.round((k.tokens_mes / k.limite_mensal_tokens) * 100)) : null;
        return (
          <div key={pv.id} className="cartao" style={{ margin: "8px 0" }}>
            <p><strong>{pv.nome}</strong> {k ? (k.ativa ? <span className="selo ok">{pv.id === "openrouter_free" && k.failover ? "Automático" : "Ativa"}</span> : <span className="selo atencao">Desligado</span>) : <span className="selo atencao">Sem chave</span>} {k?.principal && <span className="selo">principal</span>}</p>
            <p className="suave">{pv.aviso}</p>
            {GUIAS[pv.id] && <GuiaProvedorFaixa guia={GUIAS[pv.id]} />}
            {k && !aberto && (
              <>
                <p className="suave">Chave terminada em <code>{k.final_chave}</code> · modelo <code>{k.modelo}</code>{k.base_url ? <> · <code>{k.base_url}</code></> : null}</p>
                <p className="suave">Uso no mês: {k.tokens_mes.toLocaleString("pt-BR")} tokens{k.limite_mensal_tokens ? ` de ${k.limite_mensal_tokens.toLocaleString("pt-BR")} (${pct}%)` : " (sem limite definido)"}.</p>
                {pv.id === "openrouter_free" && (
                  <fieldset disabled={ocupado} aria-label="Modo do modelo gratuito">
                    <legend>Modo</legend>
                    {MODOS_FREE.map((m) => (
                      <label key={m.id} className="linha marcar-linha"><input type="radio" name="modo-free" checked={modoDaChave(k) === m.id} onChange={() => void mudarModoFree(m.id)} /><span><strong>{m.titulo}</strong> — {m.descricao}</span></label>
                    ))}
                  </fieldset>
                )}
                <div className="linha">
                  <button className="sec" disabled={ocupado} onClick={() => void chamar({ acao: "testar_chave", provedor: pv.id }, "A chave respondeu normalmente.")}>Testar chave</button>
                  {!k.principal && pv.id !== "openrouter_free" && <button className="sec" disabled={ocupado} onClick={() => void chamar({ acao: "definir_principal", provedor: pv.id }, "Provedor principal atualizado.")}>Usar como principal</button>}
                  <button className="sec" onClick={() => setAbertos((x) => ({ ...x, [pv.id]: true }))}>Trocar chave ou limite</button>
                  <button className="sec" disabled={ocupado} onClick={() => { if (confirm(`Remover a chave de ${pv.nome}?`)) void chamar({ acao: "remover_chave", provedor: pv.id }, "Chave removida."); }}>Remover</button>
                </div>
              </>
            )}
            {aberto && (
              <form onSubmit={(e) => void salvarChave(e, pv.id)}>
                {pv.precisaEndereco && <label>Endereço da API (https)<input value={v.base} onChange={(e) => mudar(pv.id, { base: e.target.value })} placeholder="https://api.groq.com/openai/v1" required /></label>}
                <label>Chave de API<input type="password" value={v.chave} onChange={(e) => mudar(pv.id, { chave: e.target.value })} required minLength={8} autoComplete="new-password" spellCheck={false} /></label>
                <label>Modelo{pv.precisaEndereco ? "" : " (opcional)"}<input value={v.modelo} onChange={(e) => mudar(pv.id, { modelo: e.target.value })} required={pv.precisaEndereco} placeholder={pv.modelo ? `padrão: ${pv.modelo}` : "nome do modelo no seu provedor"} /></label>
                <label>Limite mensal de tokens (opcional)<input inputMode="numeric" value={v.limite} onChange={(e) => mudar(pv.id, { limite: e.target.value.replace(/\D/g, "") })} placeholder="ex.: 500000" /></label>
                <div className="linha"><button disabled={ocupado}>Salvar chave</button>{k && <button type="button" className="sec" onClick={() => setAbertos((x) => ({ ...x, [pv.id]: false }))}>Cancelar</button>}</div>
              </form>
            )}
          </div>
        );
      })}

      <h2>Busca na web (Firecrawl)</h2>
      <p className="suave">Permite o Nano pesquisar páginas técnicas e fotos candidatas da peça. Tudo volta como pista a conferir: não prova aplicação, código nem direito de uso da imagem. Crie a chave em firecrawl.dev (API Keys) e cole aqui; o sistema testa a chave antes de guardar. Cada busca gasta crédito da sua conta Firecrawl, por isso há um limite mensal.</p>
      <GuiaProvedorFaixa guia={GUIAS.firecrawl} />
      {fc && !editandoFc ? (
        <div>
          <p className="suave">Chave terminada em <code>{fc.final_chave}</code> · {fc.buscas_mes} de {fc.limite_mensal ?? "sem limite"} buscas usadas neste mês</p>
          <div className="linha"><span className="selo ok">Ativa</span>
            <button className="sec" disabled={ocupado} onClick={() => void chamar({ acao: "testar_busca_firecrawl" }, "A chave respondeu normalmente.")}>Testar chave</button>
            <button className="sec" onClick={() => setEditandoFc(true)}>Trocar chave ou limite</button>
            <button className="sec" disabled={ocupado} onClick={() => { if (confirm("Desligar a busca na web?")) void chamar({ acao: "remover_busca_firecrawl" }, "Busca na web desligada e chave apagada."); }}>Desligar</button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void salvarFirecrawl(e)}>
          <label>Chave do Firecrawl<input type="password" value={fcChave} onChange={(e) => setFcChave(e.target.value)} required minLength={20} placeholder="fc-..." autoComplete="new-password" spellCheck={false} /></label>
          <label>Limite de buscas por mês<input value={fcLimite} onChange={(e) => setFcLimite(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="300" /></label>
          <div className="linha"><button disabled={ocupado}>Testar e salvar</button>{fc && <button type="button" className="sec" onClick={() => setEditandoFc(false)}>Cancelar</button>}</div>
        </form>
      )}

      <h2>Busca de imagem de produto (Google, legado)</h2>
      <p className="suave">Opção antiga: o Google encerrou novas contas desta busca em 20/01/2026. Se você já tem uma chave, ela continua valendo até 01/01/2027; se não, use o Firecrawl acima.</p>
      {busca && !editandoBusca ? (
        <div className="linha"><span className="selo ok">Ativa</span>
          <button className="sec" onClick={() => setEditandoBusca(true)}>Trocar</button>
          <button className="sec" disabled={ocupado} onClick={() => { if (confirm("Desligar a busca de imagens?")) void chamar({ acao: "remover_busca_imagem" }, "Desligada."); }}>Desligar</button>
        </div>
      ) : (
        <form onSubmit={(e) => void salvarBusca(e)}>
          <label>Chave de API do Google<input type="password" value={buscaChave} onChange={(e) => setBuscaChave(e.target.value)} required minLength={10} autoComplete="new-password" spellCheck={false} /></label>
          <label>Mecanismo de busca (cx)<input value={buscaCx} onChange={(e) => setBuscaCx(e.target.value)} required placeholder="ex.: a1b2c3d4e5f6g7h8i" /></label>
          <div className="linha"><button disabled={ocupado}>Salvar</button>{busca && <button type="button" className="sec" onClick={() => setEditandoBusca(false)}>Cancelar</button>}</div>
        </form>
      )}

      <h2>Plugins e conexões</h2>
      <p className="suave">Aqui o Nano é <strong>cliente de plugins externos</strong>. Não confunda com o Gateway MCP, em que GPT/Claude são clientes das ferramentas do Nano. O cadastro de tipo MCP, LLM ou plugin_pull <strong>não estabelece sessão nem habilita execução</strong>.</p>
      <div className="cartao" aria-label="Matriz efetiva de permissões dos plugins">
        <h3>Escopos e limites efetivos</h3>
        <p><strong>API SDK v1 / LOW:</strong> há adaptador de chamada, porém a integração dos registros do banco ao chat do Nano ainda não está homologada. O cadastro só pode ser habilitado após teste positivo, capacidades selecionadas e ativação explícita. Endpoints externos são serviços de terceiros: classificar LOW não comprova leitura sem efeitos.</p>
        <p><strong>MCP externo, LLM e plugin_pull:</strong> cadastráveis, mas <strong>execução bloqueada</strong> até existir um adaptador homologado, escopo próprio e testes.</p>
        <p><strong>MEDIUM, HIGH e CRITICAL:</strong> nunca são autorizados a executar automaticamente. Exigem fluxo próprio de consentimento, auditoria e aprovação para qualquer operação sensível.</p>
        <p><strong>Nano → Bling:</strong> propor não é aprovar, gravar, emitir NF ou transferir estoque; operações reais continuam restritas à Central de Aprovações e às permissões específicas.</p>
      </div>
      {plugins.length === 0 && <p className="suave">Nenhum plugin cadastrado.</p>}
      {plugins.map((p) => (
        <div key={p.id} className="cartao" style={{ margin: "8px 0" }}>
          <p><strong>{p.nome}</strong> <span className={`selo ${p.ativo && podeAtivar(p) ? "ok" : "atencao"}`}>{p.ativo && podeAtivar(p) ? "API testada / cadastrada (execução a validar)" : p.ativo ? "Marcado ativo — execução bloqueada" : "Desligado"}</span> <span className="selo">{p.tipo}</span> <span className="selo">risco {p.risco}</span></p>
          <p className="suave">{p.url ?? "sem endereço"} · {p.capacidades.length ? p.capacidades.map((c) => CAPACIDADES.find(([k]) => k === c)?.[1] ?? c).join(", ") : "sem capacidades"}</p>
          <p className="suave">{p.ultimo_teste_ok === null ? "Ainda não testado." : `Último teste: ${p.ultimo_teste_ok ? "ok" : "falhou"} em ${new Date(p.ultimo_teste_em ?? "").toLocaleString("pt-BR")}.`}{p.tipo !== "api" ? " Protocolo cadastrado; execução MCP/LLM/pull não implementada." : ""}{p.risco !== "LOW" ? " Risco acima de LOW: ativação e execução automáticas bloqueadas." : ""}</p>
          <div className="linha">
            {p.tipo === "api" && <button className="sec" disabled={ocupado} onClick={() => void chamar({ acao: "testar_plugin", id: p.id }, "O plugin respondeu.")}>Testar</button>}
            {p.ativo
              ? <button className="sec" disabled={ocupado} onClick={() => void chamar({ acao: "desativar_plugin", id: p.id }, "Plugin desligado.")}>Desligar</button>
              : <button disabled={ocupado || !podeAtivar(p)} title={!podeAtivar(p) ? "Somente API SDK v1, risco LOW, URL e teste bem-sucedido podem ser ativados." : undefined} onClick={() => void chamar({ acao: "ativar_plugin", id: p.id }, "Plugin ativado.")}>{podeAtivar(p) ? "Ativar" : "Ativação bloqueada"}</button>}
            <button className="sec" disabled={ocupado} onClick={() => { if (confirm(`Remover o plugin ${p.nome}?`)) void chamar({ acao: "remover_plugin", id: p.id }, "Plugin removido."); }}>Remover</button>
          </div>
        </div>
      ))}

      {novo ? (
        <form onSubmit={(e) => void salvarPlugin(e)}>
          <label>Nome<input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required minLength={2} maxLength={60} /></label>
          <label>Tipo<select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{TIPOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <p className="suave">{TIPOS.find(([k]) => k === f.tipo)?.[2]}</p>
          <label>Endereço (https)<input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://api.exemplo.com.br/conecta" required={f.tipo === "api"} /></label>
          <label>Credencial (opcional)<input type="password" value={f.credencial} onChange={(e) => setF({ ...f, credencial: e.target.value })} autoComplete="new-password" spellCheck={false} /></label>
          <label>Risco<select value={f.risco} onChange={(e) => setF({ ...f, risco: e.target.value })}><option value="LOW">LOW (exige serviço externo confiável e testado)</option><option value="MEDIUM">MEDIUM (exige aprovação)</option><option value="HIGH">HIGH</option><option value="CRITICAL">CRITICAL</option></select></label>
          <fieldset><legend>Capacidades habilitadas</legend>
            {CAPACIDADES.map(([k, t]) => <label key={k} className="linha"><input type="checkbox" checked={f.caps.includes(k)} onChange={() => alternar(k)} style={{ width: "auto" }} /> {t}</label>)}
          </fieldset>
          <div className="linha"><button disabled={ocupado}>Salvar plugin</button><button type="button" className="sec" onClick={() => setNovo(false)}>Cancelar</button></div>
        </form>
      ) : <div className="linha"><button className="sec" onClick={() => setNovo(true)}>Adicionar plugin ou conexão</button></div>}
    </div>
  );
}
