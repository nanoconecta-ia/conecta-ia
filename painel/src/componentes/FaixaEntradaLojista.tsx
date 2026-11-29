// Faixa de entrada do lojista. Mostra o caminho de 4 passos (conectar, sincronizar,
// revisar, apresentar), os cartões de conectores MCP (Gateway, Conectores, Integrações)
// e o status agregado de automação. 100% leitura: nenhum botão aqui grava no Bling,
// aprova proposta ou publica. Os ids e nomes vêm do App.tsx; as contagens, do espelho
// autenticado (RLS da loja do usuário).
import { useEffect, useState } from "react";
import { supabase } from "../supabase.ts";
import { IconeMA } from "./IconeMA.tsx";

type Props = {
  lojaId: string;
  lojaSlug: string;
  produtosEspelho: number | null | undefined;
  propostasFila: number | null | undefined;
  publicados: number | null | undefined;
};

type StatusAutomacao = { pausados: number | null; total: number | null; erro: boolean };

async function lerStatusAutomacao(lojaId: string): Promise<StatusAutomacao> {
  try {
    const [p, t] = await Promise.all([
      supabase.from("produto_automacao").select("produto_id", { count: "exact", head: true }).eq("loja_id", lojaId).eq("pausado", true),
      supabase.from("produto_automacao").select("produto_id", { count: "exact", head: true }).eq("loja_id", lojaId),
    ]);
    if (p.error || t.error) return { pausados: null, total: null, erro: true };
    return { pausados: p.count ?? 0, total: t.count ?? 0, erro: false };
  } catch { return { pausados: null, total: null, erro: true }; }
}

const numero = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR"));

export function FaixaEntradaLojista({ lojaId, lojaSlug, produtosEspelho, propostasFila, publicados }: Props) {
  const [auto, setAuto] = useState<StatusAutomacao | null>(null);
  useEffect(() => { let ativo = true; void lerStatusAutomacao(lojaId).then(r => { if (ativo) setAuto(r); }); return () => { ativo = false; }; }, [lojaId]);

  const passo1Ok = (produtosEspelho ?? 0) > 0;
  const passo2Ok = passo1Ok;
  const passo3Pend = (propostasFila ?? 0) > 0;
  const passo4Ok = (publicados ?? 0) > 0;

  return (
    <section className="ap-faixa-entrada" aria-labelledby="ap-faixa-entrada-titulo" data-faixa-versao="1.0">
      <header className="ap-heading">
        <div>
          <span className="ap-eyebrow">MA DISPLAY · CAMINHO DO LOJISTA</span>
          <h2 id="ap-faixa-entrada-titulo">Como o seu catálogo entra no ar</h2>
          <p>Os quatro passos são sequenciais. Nenhum deles grava no Bling, aprova proposta ou publica produto por conta própria.</p>
        </div>
      </header>

      <ol className="ap-passos" role="list">
        <li className={passo1Ok ? "feito" : "pendente"}>
          <div className="ap-passo-topo"><IconeMA id="raiz.erp" tamanho={28} variante={passo1Ok ? "aco" : "vermelho"} /><span className="ap-passo-n">1</span></div>
          <h3>Conectar o Bling</h3>
          <p>App do Bling por loja, com Client ID e Client Secret cifrados no servidor. Nenhuma credencial fica no navegador.</p>
          <a href="#/bling">{passo1Ok ? "Conferir conexão →" : "Conectar agora →"}</a>
        </li>
        <li className={passo2Ok ? "feito" : "pendente"}>
          <div className="ap-passo-topo"><IconeMA id="raiz.lifecycle" tamanho={28} variante={passo2Ok ? "aco" : "vermelho"} /><span className="ap-passo-n">2</span></div>
          <h3>Sincronizar o espelho</h3>
          <p>Leitura do catálogo e do estoque. O espelho é somente leitura: nenhum saldo é criado ou alterado por esta plataforma.</p>
          <a href="#/catalogo-espelho">{passo2Ok ? `Conferir ${numero(produtosEspelho)} produtos →` : "Abrir espelho ERP →"}</a>
        </li>
        <li className={passo3Pend ? "atencao" : "feito"}>
          <div className="ap-passo-topo"><IconeMA id="raiz.engineering" tamanho={28} variante={passo3Pend ? "vermelho" : "aco"} /><span className="ap-passo-n">3</span></div>
          <h3>Revisar propostas do Nano</h3>
          <p>Enriquecimento com fonte e nível de confiança. A aprovação é humana, campo a campo; publicar é uma etapa separada.</p>
          <a href="#/fila">{propostasFila == null ? "Abrir fila →" : `${numero(propostasFila)} propostas pendentes →`}</a>
        </li>
        <li className={passo4Ok ? "feito" : "pendente"}>
          <div className="ap-passo-topo"><IconeMA id="raiz.taxonomy" tamanho={28} variante={passo4Ok ? "aco" : "vermelho"} /><span className="ap-passo-n">4</span></div>
          <h3>Apresentar na vitrine</h3>
          <p>Só os campos liberados pelo lojista chegam à loja pública. Catálogo informativo sem preço enquanto o preço não for autorizado.</p>
          <a href={lojaSlug === "mobis" ? "#/ma-display" : "#/publicacao"}>{passo4Ok ? `${numero(publicados)} publicados →` : "Ver catálogo HM →"}</a>
        </li>
      </ol>

      <div className="ap-kicker"><span>Conectores e agentes externos</span><b>Chaves, pareamentos e integrações de IA — cada um com seu escopo</b></div>
      <div className="ap-conectores-grade">
        <article>
          <IconeMA id="raiz.radar" tamanho={34} variante="aco" />
          <h3>Gateway MCP</h3>
          <p>Chaves por loja para clientes externos (ChatGPT, Claude, Gemini) usarem as ferramentas de leitura e proposta — nunca aprovar ou executar.</p>
          <a href="#/gateway">Abrir gateway →</a>
        </article>
        <article>
          <IconeMA id="raiz.lifecycle" tamanho={34} variante="aco" />
          <h3>Agentes pareados</h3>
          <p>Pareamento por QR com agentes autorizados. Cada sessão tem escopo, validade e pode ser revogada a qualquer momento.</p>
          <a href="#/conectores">Ver conectores →</a>
        </article>
        <article>
          <IconeMA id="raiz.engineering" tamanho={34} variante="aco" />
          <h3>Integrações de IA</h3>
          <p>Plugins e provedores de LLM, um a um, com capacidades e risco próprios. Nenhum plugin substitui a aprovação humana.</p>
          <a href="#/integracoes">Abrir integrações →</a>
        </article>
      </div>

      <aside className="ap-auto-chip" role="note" data-auto-status={auto?.erro ? "indisponivel" : auto && auto.pausados === auto.total && (auto.total ?? 0) > 0 ? "pausado-total" : "misto"}>
        <strong>Automação do cadastro</strong>
        {auto == null ? <span>Consultando…</span> : auto.erro ? <span>Status indisponível. Tente novamente mais tarde.</span> : (
          <span>
            {numero(auto.pausados)} de {numero(auto.total)} produtos com <code>produto_automacao.pausado = true</code>.
            {" "}Enquanto o produto está pausado, nenhum agente — interno ou pareado — grava nele, mesmo se a ferramenta esquecer de checar.
          </span>
        )}
      </aside>
    </section>
  );
}
