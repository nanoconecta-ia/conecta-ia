import type { ReactNode } from "react";
import logoOficial from "../assets/marcas/mobis-logo-oficial-2027.png";

/**
 * ÚNICO componente de logotipo para páginas showroom.
 * Não reconstruir MA com texto, SVG novo, filtros ou gerador de imagem.
 * O arquivo importado é o PNG original aprovado: sem moldura externa e com ponto vermelho no i.
 */
export function MarcaMobisOficial({
  link = "#/loja/mobis",
  complemento,
  compacta = false,
}: {
  link?: string;
  complemento?: ReactNode;
  compacta?: boolean;
}) {
  return <div className={"sm-marca"+(compacta ? " sm-marca-compacta" : "")}>
    <a href={link} className="sm-marca-link" aria-label="Mobis Autopeças — voltar à loja">
      <img src={logoOficial} alt="MOBIS AUTOPEÇAS — logotipo oficial MA" width={2172} height={724} />
    </a>
    <div className="sm-marca-legenda">
      <strong>Loja revendedora independente</strong>
      {complemento&&<span>{complemento}</span>}
    </div>
  </div>;
}
