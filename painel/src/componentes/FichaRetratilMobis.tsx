import {useEffect,useRef,useState} from "react";
import {SUPABASE_URL,SUPABASE_CHAVE_PUBLICAVEL} from "../config.ts";
import {GaleriaFotosMobis} from "./GaleriaFotosMobis.tsx";
import {type FichaVeiculo,type FichaProduto,type EspecificacaoPublica} from "../lib/ficha.ts";
import {FichaEngenhariaMobis} from "./FichaEngenhariaMobis.tsx";
import {engenhariaPublica} from "../lib/maDisplayPublico.ts";
type Produto=FichaProduto&{consulta_previa?:boolean;referencias_aprovadas?:{tipo:string;valor:string}[]};
type Resposta={produtos?:Produto[];ficha?:{veiculos?:FichaVeiculo[];fotos?:string[];especificacoes?:EspecificacaoPublica[];perfis_visuais?:unknown};loja?:{slug:string}};
export function FichaRetratilMobis({slug,sku,fechar}:{slug:string;sku:string;fechar:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [dados,setDados]=useState<Resposta|null>(null);
  const [erro,setErro]=useState(false);
  useEffect(()=>{
    const el=dialog.current;if(!el)return;
    const foco=document.activeElement as HTMLElement|null;
    const overflow=document.body.style.overflow;document.body.style.overflow="hidden";el.showModal();
    return()=>{if(el.open)el.close();document.body.style.overflow=overflow;foco?.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{
    const ctrl=new AbortController();
    setDados(null);setErro(false);
    void fetch(SUPABASE_URL+"/functions/v1/loja-publica",{
      method:"POST",signal:ctrl.signal,headers:{"content-type":"application/json",apikey:SUPABASE_CHAVE_PUBLICAVEL},
      body:JSON.stringify({slug,sku,q:sku,referencia_exata:true})
    }).then(async r=>{if(!r.ok)throw Error("consulta");return await r.json() as Resposta;})
      .then(j=>{if(ctrl.signal.aborted)return;if(j.loja?.slug!==slug||!j.produtos?.some(p=>p.sku===sku))throw Error("SKU");setDados(j);})
      .catch(()=>{if(!ctrl.signal.aborted)setErro(true);});
    return()=>ctrl.abort();
  },[slug,sku]);
  const produto=dados?.produtos?.find(p=>p.sku===sku);
  const fotos=produto?[...new Set([produto.imagem,...(dados?.ficha?.fotos??[])].filter((f):f is string=>typeof f==="string"&&!!f))]:[];
  const veiculos=produto?.consulta_previa?[]:dados?.ficha?.veiculos??[];
  const engenharia=engenhariaPublica({previa:produto?.consulta_previa===true,referencias:produto?.referencias_aprovadas});
  const referencias=[...engenharia.identidade,...engenharia.oem,...engenharia.intercambio];
  return <dialog ref={dialog} className="ma-ficha-retratil" aria-labelledby="ma-ficha-titulo" onCancel={e=>{e.preventDefault();fechar();}}
    onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)fechar();}}}>
    <header><h2 id="ma-ficha-titulo">Detalhes do produto</h2><button type="button" onClick={fechar} aria-label="Fechar ficha">×</button></header>
    <div className="ma-ficha-retratil-corpo">
      {erro?<p role="alert">Não foi possível consultar a ficha deste SKU. Feche e tente novamente.</p>:!produto?<p role="status">Consultando ficha autorizada…</p>:<>
        <div className={"ma-ficha-retratil-foto"+(fotos.length?"":" ma-ficha-sem-foto")}><GaleriaFotosMobis sku={sku} fotos={fotos}/></div><div className="ma-ficha-informacoes">
        <h3>{produto.nome}</h3><dl><dt>Marca</dt><dd>{produto.marca||"Em validação"}</dd><dt>SKU</dt><dd className="mono">{sku}</dd></dl>
        <section aria-label="Referências aprovadas"><h4>Referências aprovadas</h4>{referencias.length?<ul>{referencias.map(r=><li key={r.tipo+":"+r.valor}><span>{r.tipo.toUpperCase()}</span> <strong className="mono">{r.valor}</strong></li>)}</ul>:<p>Referências em validação.</p>}</section>
        <FichaEngenhariaMobis compacta key={sku} previa={produto.consulta_previa===true} referencias={produto.referencias_aprovadas} veiculos={veiculos} especificacoes={dados?.ficha?.especificacoes} perfis={dados?.ficha?.perfis_visuais}/>
        <section><h4>Descrição técnica</h4><p>{produto.descricao||"Descrição em preparação."}</p></section>
        </div><footer className="ma-ficha-acoes"><strong>Preço sob consulta</strong>
        {produto.whatsapp&&<a className="ma-ficha-wa" href={produto.whatsapp} target="_blank" rel="noopener noreferrer">Consultar peça no WhatsApp</a>}</footer>
      </>}
    </div>
  </dialog>;
}