// Studio do Nano.IA — centro de comando industrial (HMI) do Conecta.IA.
// Fase 1: shell visual com barra de ambiente, LEDs de status e 4 módulos (Orquestrador MCP,
// Laboratório de Agentes, Validador Técnico Diesel, Porteiro & Quality Gates).
// Governança embutida: nenhum módulo deste shell executa escrita sensível; qualquer ação
// crítica abre o detalhe do módulo que, por sua vez, exige autorização conforme regra do porteiro.
import { useEffect, useMemo, useState } from "react";
import { ir } from "../lib/rota.ts";
import "./estudio-nano-ia.css";

type Ambiente = "desenvolvimento" | "testes" | "homologacao" | "integracao" | "producao";
type StatusLED = "online" | "homologacao" | "bloqueado" | "neutro";
type Modulo = {
  id: "orquestrador" | "laboratorio" | "validador" | "porteiro";
  numero: string;
  titulo: string;
  resumo: string;
  integracoes: string[];
  status: StatusLED;
  statusTexto: string;
  rota?: string;
};

const AMBIENTES: {id:Ambiente;rotulo:string;cor:string}[] = [
  { id:"desenvolvimento", rotulo:"DEV",        cor:"#4A90E2" },
  { id:"testes",          rotulo:"TESTES",     cor:"#9F6BD6" },
  { id:"homologacao",     rotulo:"HOMOLOG.",   cor:"#E8B04B" },
  { id:"integracao",      rotulo:"INTEGRAÇÃO", cor:"#F2884B" },
  { id:"producao",        rotulo:"PRODUÇÃO",   cor:"#E2181A" },
];

const MODULOS: Modulo[] = [
  {
    id:"orquestrador",
    numero:"M01",
    titulo:"Orquestrador MCP",
    resumo:"Ferramentas conectadas, permissões de leitura/escrita e pontes entre agentes.",
    integracoes:["Bling ERP","Supabase","PartSouq","WhatsApp Business"],
    status:"online",
    statusTexto:"3 pontes ativas · 1 em manutenção",
    rota:"/gateway-mcp",
  },
  {
    id:"laboratorio",
    numero:"M02",
    titulo:"Laboratório de Agentes",
    resumo:"Criar e versionar prompts, regras de negócio e fluxos do Nano.IA em sandbox.",
    integracoes:["GitHub nanoconecta-ia/conecta-ia","Claude Code"],
    status:"neutro",
    statusTexto:"Sandbox isolado · sem publicação pendente",
    rota:"/estudio",
  },
  {
    id:"validador",
    numero:"M03",
    titulo:"Validador Técnico — Diesel",
    resumo:"OEM, SKU homologado, cruzamentos, aplicação por motor/ano/geração, Euro 3 / Euro 5.",
    integracoes:["EPC/PartSouq","Bling ERP","Catálogos técnicos"],
    status:"homologacao",
    statusTexto:"Protocolo cronologia · em revisão humana",
    rota:"/catalogo",
  },
  {
    id:"porteiro",
    numero:"M04",
    titulo:"Porteiro & Quality Gates",
    resumo:"Avanço entre ambientes, exigência de evidências/commits e bloqueio sem autorização.",
    integracoes:["Supabase (auditoria)","GitHub Actions"],
    status:"bloqueado",
    statusTexto:"produto_automacao.pausado · escrita travada",
    rota:"/aprovacoes",
  },
];

function Led({ status }: { status: StatusLED }) {
  return <span className={`eni-led eni-led-${status}`} aria-hidden="true" />;
}

/** Shell HMI do Studio Nano.IA. Fase 1: navegação para módulos existentes + governança visual.
 * Nenhuma ação deste shell escreve no Bling, no banco, ou publica. As escolhas mudam só o próprio shell. */
export function EstudioNanoIA() {
  const [ambiente, setAmbiente] = useState<Ambiente>("desenvolvimento");
  const [agora, setAgora] = useState(new Date());

  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);

  const relogio = useMemo(() => agora.toLocaleTimeString("pt-BR", {hour:"2-digit",minute:"2-digit",second:"2-digit"}), [agora]);
  const emProducao = ambiente === "producao";

  return (
    <main className={`eni-main ${emProducao ? "eni-producao" : ""}`}>
      <header className="eni-header" role="banner">
        <div className="eni-marca">
          <strong className="eni-marca-nome">STUDIO</strong>
          <span className="eni-marca-sub">NANO<em>.IA</em></span>
          <span className="eni-marca-tag">HMI · CENTRO DE COMANDO</span>
        </div>
        <div className="eni-marca-meta" role="status" aria-live="polite">
          <div className="eni-metrica"><span>SESSÃO</span><strong>{relogio}</strong></div>
          <div className="eni-metrica"><span>LOJA</span><strong>MOBIS</strong></div>
          <div className="eni-metrica"><span>CONECTA.IA</span><strong className="eni-online"><Led status="online"/> ONLINE</strong></div>
        </div>
      </header>

      <nav className={`eni-esteira ${emProducao ? "eni-esteira-prod" : ""}`} aria-label="Esteira de ambientes">
        <span className="eni-esteira-rotulo">AMBIENTE</span>
        <ol>
          {AMBIENTES.map((a,i) => (
            <li key={a.id} className={a.id === ambiente ? "eni-ambiente-ativo" : ""}>
              <button
                type="button"
                aria-pressed={a.id === ambiente}
                onClick={() => setAmbiente(a.id)}
                style={{ "--cor-amb": a.cor } as React.CSSProperties}
              >
                <span className="eni-ambiente-num">{String(i+1).padStart(2,"0")}</span>
                <span className="eni-ambiente-rot">{a.rotulo}</span>
              </button>
              {i < AMBIENTES.length - 1 && <span className="eni-ambiente-seta" aria-hidden="true">→</span>}
            </li>
          ))}
        </ol>
        {emProducao && (
          <p className="eni-alerta-prod" role="alert">
            <Led status="bloqueado" /> ATENÇÃO — ambiente de PRODUÇÃO. Toda escrita exige autorização humana e deixa trilha de evidências.
          </p>
        )}
      </nav>

      <section className="eni-telemetria" aria-label="Telemetria resumida">
        <div className="eni-tel-item">
          <span className="eni-tel-rotulo">PORTEIRO</span>
          <strong className="eni-tel-valor"><Led status="bloqueado"/> ESCRITA TRAVADA</strong>
          <small>produto_automacao.pausado</small>
        </div>
        <div className="eni-tel-item">
          <span className="eni-tel-rotulo">EVIDÊNCIAS</span>
          <strong className="eni-tel-valor"><Led status="online"/> HABILITADAS</strong>
          <small>commit + teste + gate obrigatórios</small>
        </div>
        <div className="eni-tel-item">
          <span className="eni-tel-rotulo">ROLLBACK</span>
          <strong className="eni-tel-valor"><Led status="homologacao"/> DISPONÍVEL</strong>
          <small>versão anterior preservada</small>
        </div>
        <div className="eni-tel-item">
          <span className="eni-tel-rotulo">AUDITORIA</span>
          <strong className="eni-tel-valor"><Led status="online"/> ATIVA</strong>
          <small>auditoria imutável no Supabase</small>
        </div>
      </section>

      <section className="eni-modulos" aria-label="Módulos operacionais do Studio Nano.IA">
        {MODULOS.map(m => (
          <article key={m.id} className="eni-mod-card">
            <header className="eni-mod-cab">
              <div>
                <span className="eni-mod-num">{m.numero}</span>
                <h2>{m.titulo}</h2>
              </div>
              <span className={`eni-mod-status eni-mod-status-${m.status}`}>
                <Led status={m.status}/> {m.statusTexto}
              </span>
            </header>
            <p className="eni-mod-resumo">{m.resumo}</p>
            <ul className="eni-mod-integracoes">
              {m.integracoes.map(i => <li key={i}>{i}</li>)}
            </ul>
            <footer className="eni-mod-rodape">
              <button
                type="button"
                className="eni-mod-abrir"
                disabled={!m.rota}
                onClick={() => m.rota && ir(m.rota)}
              >
                Abrir módulo →
              </button>
              <button type="button" className="eni-mod-rollback" disabled>
                ↶ Rollback
              </button>
            </footer>
          </article>
        ))}
      </section>

      <section className="eni-mobile-approval" aria-label="Painel de aprovação (acesso rápido)">
        <h3><Led status="homologacao"/> PAINEL DO PORTEIRO (modo rápido)</h3>
        <p>Modo pensado para smartphone na oficina: aprovar/rejeitar publicações pendentes, ver alertas críticos e status geral. Esta seção aparece com destaque em telas pequenas.</p>
        <div className="eni-mobile-acoes">
          <button type="button" className="eni-botao-primario" onClick={() => ir("/aprovacoes")}>Ver aprovações pendentes</button>
          <button type="button" className="eni-botao-secundario" onClick={() => ir("/indicadores")}>Indicadores</button>
        </div>
      </section>

      <footer className="eni-rodape">
        <p>
          Shell HMI — fase 1 (visual + navegação). Os módulos levam às telas já existentes do Conecta.IA.
          Nenhum controle deste shell altera banco, Bling, preço, estoque ou taxonomia. A seleção de ambiente é visual;
          ações críticas por módulo continuam exigindo autorização humana com trilha de evidências.
        </p>
      </footer>
    </main>
  );
}
