import { useState, type CSSProperties } from "react";
import { perfisPublicos, coresDaFicha } from "../lib/maDisplayPerfil.ts";
import { engenhariaPublica, periodoDocumentado, type EntradaEngenharia } from "../lib/maDisplayPublico.ts";
import "./ma-display-engenharia.css";

const abas = ["Ficha técnica","Aplicações","Referências OEM","Intercâmbio","EPC e documentação"] as const;
const rotulos:Record<string,string>={fabricante:"Código do fabricante",ean:"EAN",sku:"SKU",oem:"OEM",similar:"Similar",substituto:"Substituto",antigo:"Código antigo"};
/** R05: mesmo componente para ficha completa e retrátil. Nunca recebe RPC privada. */
export function FichaEngenhariaMobis(props:EntradaEngenharia & {perfis?:unknown;compacta?:boolean}) {
 const [aba,setAba]=useState(0);
 const Titulo=props.compacta?"h4":"h2";
 const Subtitulo=props.compacta?"h5":"h3";
 const d=engenhariaPublica(props);
 const [contexto,setContexto]=useState<string|null>(null);
 const perfis=props.previa===true?[]:perfisPublicos(props.perfis);
 const fabricante=perfis.find(p=>p.tipo==="marca");
 const montadoras=perfis.filter(p=>p.tipo==="montadora");
 const ativo=montadoras.some(p=>p.nome===contexto)?contexto:null;
 const cores=coresDaFicha(perfis,ativo);
 const tokens={"--ma-context-accent":cores.accent,"--ma-context-deep":cores.deep,"--ma-context-soft":cores.soft} as CSSProperties;
 const refs=(rs:typeof d.oem)=>rs.length?<dl className="ma-eng-grade">{rs.map(r=><div key={r.tipo+":"+r.valor}><dt>{rotulos[r.tipo]}</dt><dd>{r.valor}</dd></div>)}</dl>:<p>Referências em validação.</p>;
 return <section className="ma-eng" style={tokens} aria-label="Engenharia de aplicações">
  <header><small>MA DISPLAY · NANO EPC BRASIL</small><Titulo className="ma-eng-titulo">Engenharia de aplicações</Titulo><p>Catálogo informativo · confirme o veículo antes da montagem.</p></header>
  {perfis.length>0&&<div className="ma-eng-contexto">
    <p>Perfil visual: <strong>{ativo??fabricante?.nome??"Mobis"}</strong> · somente aparência</p>
    <div role="group" aria-label="Identidade visual contextual">
      <button type="button" aria-pressed={ativo===null} onClick={()=>setContexto(null)}>{fabricante?.nome??"Mobis"}</button>
      {montadoras.map(p=><button key={p.nome} type="button" aria-pressed={ativo===p.nome} onClick={()=>setContexto(p.nome)}>{p.nome}</button>)}
    </div>
    <small>A escolha de cores não altera o fabricante da peça, o código ou as aplicações.</small>
  </div>}
  <div className="ma-eng-abas" role="group" aria-label="Seções técnicas">{abas.map((a,i)=><button key={a} type="button" aria-pressed={aba===i} onClick={()=>setAba(i)}>{a}</button>)}</div>
  <div className="ma-eng-painel" aria-label={abas[aba]}>
   <Subtitulo className="ma-eng-subtitulo">{abas[aba]}</Subtitulo>
   {aba===0&&<>{refs(d.identidade)}{d.especificacoes.length?<dl className="ma-eng-grade">{d.especificacoes.map((s,i)=><div key={s.campo+":"+i}><dt>{s.rotulo}</dt><dd>{s.valor}</dd></div>)}</dl>:<p>Especificações homologadas em preparação.</p>}</>}
   {aba===1&&<>{d.veiculos.length?<ul className="ma-eng-aplicacoes">{d.veiculos.map((v,i)=><li key={i}><strong>{v.modelo}</strong><span>{v.motor??"Motor não informado"}</span><small>{periodoDocumentado(v.de,v.ate)}</small></li>)}</ul>:<p>Aplicação a confirmar com a loja.</p>}<p>Mercado e versão devem ser confirmados quando não documentados. Não deduzimos aplicações brasileiras pelo nome.</p></>}
   {aba===2&&<>{refs(d.oem)}<p>Referência OEM não é código PNC nem prova de compatibilidade universal.</p></>}
   {aba===3&&<>{refs(d.intercambio)}<p>Referência cadastrada não significa equivalência funcional ou substituição bidirecional.</p></>}
   {aba===4&&<p>Pranchas e documentação técnica serão exibidas quando houver vínculo homologado e direitos de reprodução confirmados. Nenhuma imagem de catálogo externo é incorporada automaticamente.</p>}
  </div>
 </section>;
}
