// INTERFACE HM · CATÁLOGO INTELIGENTE da loja MOBIS AUTOPEÇAS.
// Página candidata (prévia/mock com ícones candidatos do ma-display-pilot).
// NÃO publica, NÃO altera banco/preço/taxonomia. Só mostra o esqueleto de navegação
// aprovado pela matriz visual. Qualquer ação concreta exige autorização humana.
import { useState, useMemo } from "react";
import iconeMotor from "../assets/ma-display-pilot/motor.svg";
import iconeCabecote from "../assets/ma-display-pilot/cabecote.svg";
import iconeVirabrequim from "../assets/ma-display-pilot/virabrequim.svg";
import iconeFreios from "../assets/ma-display-pilot/freios.svg";
import iconeSuspensao from "../assets/ma-display-pilot/suspensao.svg";
import iconeInjecao from "../assets/ma-display-pilot/injecao.svg";
import iconeArrefecimento from "../assets/ma-display-pilot/arrefecimento.svg";
import iconeEletrica from "../assets/ma-display-pilot/eletrica.svg";
import iconeTransmissao from "../assets/ma-display-pilot/transmissao.svg";
import iconeFiltragem from "../assets/ma-display-pilot/filtragem.svg";
import iconeLubrificacao from "../assets/ma-display-pilot/lubrificacao.svg";
import iconeVeicHR from "../assets/ma-display-pilot/veiculo-hr-caminhao.svg";
import iconeVeicPicape from "../assets/ma-display-pilot/veiculo-picape.svg";
import iconeVeicFurgao from "../assets/ma-display-pilot/veiculo-furgao.svg";
import iconeVeicSUV from "../assets/ma-display-pilot/veiculo-suv.svg";
import iconeVeicPasseio from "../assets/ma-display-pilot/veiculo-passeio.svg";
import iconeVeicMoto from "../assets/ma-display-pilot/veiculo-moto.svg";
import { ArvoreTecnicaSistemas } from "../componentes/ArvoreTecnicaSistemas.tsx";
import "./ma-display-catalogo.css";

type Aba = "inicio"|"peca"|"tecnico"|"veiculo"|"categoria"|"montadora"|"cruzamento"|"rastreabilidade";
type Categoria = {id:string;rotulo:string;icone:string;ativo?:boolean};
type Veiculo = {id:string;rotulo:string;icone:string;ativo?:boolean};

const CATEGORIAS: Categoria[] = [
  {id:"motor",rotulo:"Motor",icone:iconeMotor,ativo:true},
  {id:"cabecote",rotulo:"Cabeçote",icone:iconeCabecote},
  {id:"virabrequim",rotulo:"Virabrequim",icone:iconeVirabrequim},
  {id:"freios",rotulo:"Freios",icone:iconeFreios},
  {id:"suspensao",rotulo:"Suspensão",icone:iconeSuspensao},
  {id:"injecao",rotulo:"Injeção",icone:iconeInjecao},
  {id:"arrefecimento",rotulo:"Arrefecimento",icone:iconeArrefecimento},
  {id:"eletrica",rotulo:"Elétrica",icone:iconeEletrica},
  {id:"transmissao",rotulo:"Transmissão",icone:iconeTransmissao},
  {id:"filtragem",rotulo:"Filtragem",icone:iconeFiltragem},
  {id:"lubrificacao",rotulo:"Lubrificação",icone:iconeLubrificacao},
];

const VEICULOS: Veiculo[] = [
  {id:"hr",rotulo:"HR",icone:iconeVeicHR,ativo:true},
  {id:"picape",rotulo:"Picape",icone:iconeVeicPicape},
  {id:"furgao",rotulo:"Furgão",icone:iconeVeicFurgao},
  {id:"suv",rotulo:"SUV",icone:iconeVeicSUV},
  {id:"passeio",rotulo:"Passeio",icone:iconeVeicPasseio},
  {id:"moto",rotulo:"Moto",icone:iconeVeicMoto},
];

const ABAS: {id:Aba;rotulo:string}[] = [
  {id:"inicio",rotulo:"Início"},
  {id:"peca",rotulo:"Buscar Peça/SKU"},
  {id:"tecnico",rotulo:"Catálogo Técnico"},
  {id:"veiculo",rotulo:"Aplicação por Veículo"},
  {id:"categoria",rotulo:"Categorias"},
  {id:"montadora",rotulo:"Montadoras"},
  {id:"cruzamento",rotulo:"Cruzamentos OEM/SKU"},
  {id:"rastreabilidade",rotulo:"Rastreabilidade"},
];

/** Página MA DISPLAY — interface HM de navegação do catálogo inteligente MOBIS.
 * Status "Conecta.IA online" é apenas visual: não consulta serviço, não garante enriquecimento ativo.
 * Nenhum ícone constitui prova de aplicação, OEM, SKU ou disponibilidade. */
export function MADisplayCatalogo() {
  const [abaAtiva, setAbaAtiva] = useState<Aba>("inicio");
  const conectaOnline = useMemo(() => true, []); // placeholder: até existir sinal real de saúde do agente
  return (
    <main className="ma-display-main">
      <header className="ma-display-header" role="banner">
        <div className="ma-display-header-marca">
          <strong className="ma-display-mobis">MOBIS</strong>
          <span className="ma-display-sub">M <strong>A</strong> <em>DISPLAY</em></span>
        </div>
        <p className="ma-display-interface">
          <span>INTERFACE HM</span>
          <span aria-hidden="true">·</span>
          <span>CATÁLOGO INTELIGENTE</span>
        </p>
        <div className="ma-display-status" role="status" aria-live="polite">
          <span className={`ma-display-ponto ${conectaOnline ? "on" : "off"}`} aria-hidden="true" />
          <span>Conecta.IA {conectaOnline ? "online" : "offline"}</span>
        </div>
      </header>

      <nav className="ma-display-nav" aria-label="Navegação do catálogo">
        {ABAS.map(a => (
          <button
            key={a.id}
            type="button"
            className={`ma-display-aba ${abaAtiva === a.id ? "ativa" : ""}`}
            aria-pressed={abaAtiva === a.id}
            onClick={() => setAbaAtiva(a.id)}
          >
            {a.rotulo}
          </button>
        ))}
      </nav>

      <p className="ma-display-aviso" role="note">
        Prévia — mesmo padrão de nós no Painel Conecta e na Vitrine pública
      </p>

      {abaAtiva === "tecnico" && <ArvoreTecnicaSistemas />}

      <section className="ma-display-secao" aria-labelledby="ma-display-cat-titulo">
        <h2 id="ma-display-cat-titulo" className="ma-display-secao-titulo">
          <span className="ma-display-bar" aria-hidden="true" />
          CATEGORIAS PRINCIPAIS (SISTEMAS E COMPONENTES)
        </h2>
        <div className="ma-display-grade ma-display-grade-categorias">
          {CATEGORIAS.map(c => (
            <button
              key={c.id}
              type="button"
              className={`ma-display-card ${c.ativo ? "ativo" : ""}`}
              aria-label={`Abrir categoria ${c.rotulo}`}
              aria-pressed={!!c.ativo}
            >
              <span className="ma-display-card-img">
                <img src={c.icone} alt="" aria-hidden="true" loading="lazy" />
              </span>
              <span className="ma-display-card-rotulo">{c.rotulo}</span>
            </button>
          ))}
          <div className="ma-display-card ma-display-card-mais" aria-hidden="true">
            <span className="ma-display-card-mais-texto">+ demais</span>
          </div>
        </div>
      </section>

      <section className="ma-display-secao" aria-labelledby="ma-display-vei-titulo">
        <h2 id="ma-display-vei-titulo" className="ma-display-secao-titulo">
          <span className="ma-display-bar" aria-hidden="true" />
          BUSCAR POR VEÍCULO (TAXONOMIA POR MONTADORA)
        </h2>
        <div className="ma-display-grade ma-display-grade-veiculos">
          {VEICULOS.map(v => (
            <button
              key={v.id}
              type="button"
              className={`ma-display-card ${v.ativo ? "ativo" : ""}`}
              aria-label={`Filtrar por ${v.rotulo}`}
              aria-pressed={!!v.ativo}
            >
              <span className="ma-display-card-img">
                <img src={v.icone} alt="" aria-hidden="true" loading="lazy" />
              </span>
              <span className="ma-display-card-rotulo">{v.rotulo}</span>
            </button>
          ))}
        </div>
      </section>

      <footer className="ma-display-rodape">
        <p>
          Prévia/mock com ícones candidatos (ilustrativos). Não é tela em produção,
          não publica, não altera banco/preço/taxonomia.
        </p>
      </footer>
    </main>
  );
}
