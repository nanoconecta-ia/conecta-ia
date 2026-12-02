// Renderizador da árvore técnica pai/filho do motor. Usa os glifos canônicos de
// maIcones.ts (uso="administrativo" apresentacao="realista" quando houver variante vinculada) com o
// rótulo "Imagem ilustrativa — referência visual". Não exibe OEM, SKU, preço ou
// aplicação: é o esqueleto taxonômico que guia o lojista e o Nano.IA a colocar
// cada SKU na categoria pai/filho correta mesmo antes da foto real chegar.
import type { NoArvoreTecnica } from "../lib/arvoreTecnicaMotor.ts";
import { ARVORE_MOTOR } from "../lib/arvoreTecnicaMotor.ts";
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

/** Árvore taxonômica do motor, ilustrativa. Exemplo documental Tringo HR 16v D4CB
 * serve como caso de uso descrito pelo lojista, mas nenhum OEM, ano, montadora
 * ou aplicação é renderizado aqui. A ligação com o SKU real vem do banco. */
export function ArvoreTecnicaMotor() {
  return (
    <section className="ap-arvore-tecnica" aria-labelledby="ap-arvore-tit" data-arvore-versao="1.0">
      <header className="ap-heading">
        <div>
          <span className="ap-eyebrow">MA DISPLAY · ÁRVORE TÉCNICA PAI/FILHO</span>
          <h2 id="ap-arvore-tit">Como o Conecta.IA entende o conjunto motor</h2>
          <p>
            Esqueleto taxonômico ilustrativo. Cada nó é um lugar na categoria onde um SKU do Bling pode se encaixar.
            As imagens são referência visual própria — não puxam ativos do PartSouq, não comprovam OEM nem aplicação.
            Quando a foto real do produto chegar, ela substitui a ilustração sem mudar o lugar do SKU na árvore.
          </p>
        </div>
      </header>
      <ul className="ap-arvore-raiz" role="list">
        <No no={ARVORE_MOTOR} nivel={0} />
      </ul>
    </section>
  );
}
