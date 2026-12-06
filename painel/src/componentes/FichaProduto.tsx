import { FichaEngenhariaMobis } from "./FichaEngenhariaMobis.tsx";
import { GaleriaFotosMobis } from "./GaleriaFotosMobis.tsx";
import type { CampoTecnicoMobis } from "../lib/fichaPilotoMobis.ts";
import { IconePeca, IconeVeiculo } from "./IconePeca.tsx";
import { TIPOS_VEICULO, iconeDaCategoria } from "../lib/icones.ts";
import { montarFicha, type FichaProduto as Produto, type FichaVeiculo, type EspecificacaoPublica } from "../lib/ficha.ts";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Ficha do produto montada sozinha a partir do cadastro e das aplicações aprovadas (padrão aprovado no desenho). */
type ReferenciaAprovada = { tipo: string; valor: string };
type ProdutoComReferencias = Produto & { consulta_previa?: boolean; referencias_aprovadas?: ReferenciaAprovada[] };

export function FichaProduto({ produto, veiculos, mostrarDetalhes = false, tecnicaPiloto = null, especificacoes = [], fotosMobis, perfisVisuais }: { produto: ProdutoComReferencias; veiculos: FichaVeiculo[]; mostrarDetalhes?: boolean; tecnicaPiloto?: CampoTecnicoMobis[] | null; especificacoes?: EspecificacaoPublica[]; fotosMobis?: string[]; perfisVisuais?:unknown }) {
  const mobis = fotosMobis!==undefined;
  const previa=produto.consulta_previa===true;
  const f = montarFicha(produto, previa ? [] : veiculos);
  const referenciasOem = (produto.referencias_aprovadas ?? []).filter((r) => r.tipo === "oem" && typeof r.valor === "string" && r.valor.trim());
  return (
    <article className="ficha" aria-label={`Ficha de ${produto.nome}`}>
      <header className="ficha-topo">
        <span className="ficha-marca"><IconePeca nome={iconeDaCategoria(null, produto.nome)} tamanho={40} /> {f.marca ?? ""}</span>
        <span className="ficha-codigo"><small>CÓDIGO</small><b className="mono">{f.codigo}</b></span>
      </header>
      <div className="ficha-corpo">
        <div className="ficha-foto">{fotosMobis!==undefined?<GaleriaFotosMobis key={produto.sku} sku={produto.sku} fotos={fotosMobis}/>:produto.imagem ? <img src={produto.imagem} alt={"Foto real aprovada da peça física "+f.codigo} /> : <span>Foto real da peça em preparação</span>}</div>
        <div className="ficha-texto">
          <h1>{f.titulo}</h1>
          {f.veiculos && <p className="ficha-veiculo">{f.veiculos}</p>}
          {!mobis && f.spec && <p className="ficha-spec mono">{f.spec}</p>}
          <h2>Compatível com</h2>
          {mobis ? <p className="suave">{f.compativel.length ? "Consulte as aplicações documentadas na ficha técnica abaixo." : "Aplicação a confirmar com a loja."}</p> : f.compativel.length ? <ul>{f.compativel.map((c) => <li key={c}>{c}</li>)}</ul> : <p className="suave">Aplicação a confirmar com a loja.</p>}
          {f.tipos.length > 0 && <div className="ficha-tipos">{TIPOS_VEICULO.filter((t) => f.tipos.includes(t.chave)).map((t) => <IconeVeiculo key={t.chave} tipo={t} largura={88} />)}</div>}
          {!mobis && produto.preco != null && <p className="v-preco">{brl(produto.preco)}</p>}
        </div>
      </div>
      {mostrarDetalhes && <>{fotosMobis!==undefined&&<section className="ficha-tecnica" aria-label="Descrição do produto"><h2>Descrição do produto</h2><p>{produto.descricao?.trim()||"Descrição detalhada em preparação."}</p></section>}<section className="ficha-tecnica" aria-label="Ficha técnica">
        <h2>Ficha técnica</h2>
        {tecnicaPiloto ? <dl className="ficha-mobis-especificacoes">{tecnicaPiloto.map(c => <div key={c.rotulo} className="ficha-mobis-linha">
          <span className="ficha-mobis-tecnico-icone"><IconePeca nome={c.icone} tamanho={30}/></span>
          <dt>{c.rotulo}</dt><dd>{c.valor}{c.origem && <small className="ficha-mobis-fonte">{c.origem}</small>}</dd>
        </div>)}</dl> : <dl className="ficha-tecnica-grade">
          <div><dt>Código</dt><dd>{f.codigo}</dd></div>
          {f.marca && <div><dt>Marca</dt><dd>{f.marca}</dd></div>}
          <div><dt>Produto</dt><dd>{f.titulo}</dd></div>
          <div><dt>Aplicação</dt><dd>{f.compativel.length ? "Consulte os veículos listados" : "Em validação"}</dd></div>
        </dl>}
      </section>
      {!mobis && especificacoes.length>0 && <section className="ficha-tecnica" aria-label="Especificações homologadas">
        <h2>Especificações homologadas</h2><dl className="ficha-tecnica-grade">
          {especificacoes.map(e=><div key={e.campo}><dt>{e.rotulo}</dt><dd>{e.valor}</dd></div>)}
        </dl>
      </section>}
      {!mobis && <section className="ficha-oem" aria-label="Códigos OEM de referência">
        <h2>Códigos OEM de referência</h2>
        {referenciasOem.length ? <ul>{referenciasOem.map((r, i) => <li key={`${r.valor}-${i}`}>{r.valor}</li>)}</ul> : <p>Referências em validação.</p>}
        <p>Confirme o código e o chassi antes de comprar ou montar.</p>
      </section>}
      {mobis && <FichaEngenhariaMobis key={produto.sku} previa={previa} referencias={produto.referencias_aprovadas} veiculos={veiculos} especificacoes={especificacoes} perfis={perfisVisuais}/>}
      </>}
      {produto.whatsapp && <a className="ficha-wa" href={produto.whatsapp} target="_blank" rel="noopener noreferrer">Consultar com vendedor no WhatsApp</a>}
    </article>
  );
}
