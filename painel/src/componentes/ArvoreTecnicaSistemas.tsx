// Renderizador das árvores técnicas pai/filho por sistema. Usa glifos de
// maIcones.ts (variante realista quando houver vínculo em maIconesRealistas.ts)
// com rótulo "Imagem ilustrativa — referência visual" herdado do IconeMA.
// Sem OEM, SKU, preço ou aplicação — esqueleto taxonômico apenas.
import { useState } from "react";
import type { NoArvoreTecnica } from "../lib/arvoreTecnicaSistemas.ts";
import { ARVORES_SISTEMAS } from "../lib/arvoreTecnicaSistemas.ts";
import { IconeMA } from "./IconeMA.tsx";
import { realistaMA } from "../lib/maIconesRealistas.ts";

function No({ no, nivel }: { no: NoArvoreTecnica; nivel: number }) {
  const temRealista = !!realistaMA(no.iconeId);
  return (
    <li className="ap-arvore-no" data-arvore-nivel={nivel}>
      <div className="ap-arvore-cartao">
        <span className="ap-arvore-icone">
          <IconeMA id={no.iconeId} uso="administrativo" apresentacao={temRealista ? "realista" : "vetor"} titulo={no.rotulo} tamanho={46} />
        </span>
        <div className="ap-arvore-texto">
          <strong>{no.rotulo}</strong>
          <small>{no.nota}</small>
          <code className="ap-arvore-id">{no.iconeId}</code>
        </div>
      </div>
      {no.filhos && no.filhos.length > 0 && (
        <ul className="ap-arvore-filhos" role="list">
          {no.filhos.map(f => <No key={f.iconeId} no={f} nivel={nivel + 1} />)}
        </ul>
      )}
    </li>
  );
}

/** Painel de árvores técnicas de todos os sistemas. Lojista e agente têm a
 * referência visual pronta para encaixar um SKU na categoria pai/filho
 * correta mesmo sem foto real. */
export function ArvoreTecnicaSistemas() {
  const [ativa, setAtiva] = useState<string>(ARVORES_SISTEMAS[0].iconeId);
  const arvore = ARVORES_SISTEMAS.find(a => a.iconeId === ativa) ?? ARVORES_SISTEMAS[0];
  return (
    <section className="ap-arvore-tecnica" aria-labelledby="ap-arvore-sist-tit" data-arvore-versao="2.0">
      <header className="ap-heading">
        <div>
          <span className="ap-eyebrow">MA DISPLAY · ÁRVORE TÉCNICA PAI/FILHO POR SISTEMA</span>
          <h2 id="ap-arvore-sist-tit">Onde cada SKU encaixa na taxonomia</h2>
          <p>
            Esqueleto ilustrativo. Cada nó é uma posição na categoria pai/filho onde um SKU do Bling pode se encaixar.
            As imagens são referência visual própria — não puxam ativos do PartSouq, não comprovam OEM nem aplicação.
            Quando a foto real do produto chegar, ela substitui a ilustração sem mudar o lugar do SKU na árvore.
          </p>
        </div>
      </header>
      <nav className="ap-arvore-abas" aria-label="Sistemas">
        {ARVORES_SISTEMAS.map(a => (
          <button
            key={a.iconeId}
            type="button"
            className={`ap-arvore-aba ${ativa === a.iconeId ? "ativa" : ""}`}
            aria-pressed={ativa === a.iconeId}
            onClick={() => setAtiva(a.iconeId)}
          >
            <IconeMA id={a.iconeId} tamanho={22} variante={ativa === a.iconeId ? "vermelho" : "aco"} />
            <span>{a.rotulo}</span>
          </button>
        ))}
      </nav>
      <ul className="ap-arvore-raiz" role="list">
        <No no={arvore} nivel={0} />
      </ul>
    </section>
  );
}
