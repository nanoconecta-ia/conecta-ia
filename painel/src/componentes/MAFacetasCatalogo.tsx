import {useState} from "react";
import {IconeMA} from "./IconeMA.tsx";
import {iconeMAParaPeca} from "../lib/maIcones.ts";
import {iconeDaCategoria} from "../lib/icones.ts";
import {caminhoCategoriaMA,SEM_FILTRO_MA,type FacetaMA,type FacetasMA,type FiltroGlobalMA,type NoMA} from "../lib/maFacetas.ts";
function Identidade({item,tipo}:{item:FacetaMA;tipo:"montadora"|"marca"}){
 const [falhou,setFalhou]=useState<string|null>(null);
 return <span className="ma-faceta-identidade" data-midia-estado={item.logo&&falhou!==item.logo?"autorizada":"nome-textual"}>
 {item.logo&&falhou!==item.logo?<img src={item.logo} alt={"Logotipo "+item.nome} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFalhou(item.logo)}/>:<IconeMA id={tipo==="montadora"?"tipo.montadora":"tipo.sku"} tamanho={32} variante="aco"/>}
 <span>{item.nome}</span><small>{item.total} produto(s)</small></span>;
}
export function MAFacetasCatalogo({dados,valor,aoMudar,ocupado}:{dados:FacetasMA;valor:FiltroGlobalMA;aoMudar:(v:FiltroGlobalMA)=>void;ocupado:boolean}){
 const caminho=caminhoCategoriaMA(dados.categorias,valor.categoria);
 const [expandidos,setExpandidos]=useState<string[]>([]);
 const ids=new Set(dados.categorias.map(n=>n.id));
 function ramo(n:NoMA,ancestrais:ReadonlySet<string>){
  if(ancestrais.has(n.id))return null;
  const visitados=new Set([...ancestrais,n.id]),filhos=dados.categorias.filter(x=>x.pai_id===n.id&&!visitados.has(x.id));
  const aberto=expandidos.includes(n.id)||caminho.some(x=>x.id===n.id);
  return <li key={n.id}><div className="ma-faceta-no"><button type="button" aria-pressed={valor.categoria===n.id} disabled={ocupado} onClick={()=>aoMudar({...valor,categoria:valor.categoria===n.id?"":n.id})}><IconeMA id={iconeMAParaPeca(iconeDaCategoria(n.slug,n.nome))} tamanho={34} apresentacao="realista"/><span>{n.nome}</span><small>{n.total}</small></button>{filhos.length>0&&<button type="button" className="sec ma-faceta-expandir" aria-label={(aberto?"Recolher ":"Expandir ")+n.nome} aria-expanded={aberto} onClick={()=>setExpandidos(xs=>xs.includes(n.id)?xs.filter(x=>x!==n.id):[...xs,n.id])}>{aberto?"−":"+"}</button>}</div>{aberto&&filhos.length>0&&<ul>{filhos.map(f=>ramo(f,visitados))}</ul>}</li>;
 }
 return <section className="ma-facetas-globais" aria-label="Filtros globais MA Display">
 <header><div><strong>MA DISPLAY · Catálogo conectado</strong><small>Produtos ativos no servidor. Cada grupo respeita a pesquisa e os outros filtros; a própria seleção fica fora da contagem para permitir a troca. Montadoras somente por aplicações aprovadas.</small></div><button type="button" className="sec" disabled={ocupado} onClick={()=>aoMudar({...SEM_FILTRO_MA})}>Limpar filtros globais</button></header>
 <h3>Montadoras com aplicação aprovada</h3><div className="ma-faceta-grade">{dados.montadoras.map(m=><button key={m.id} type="button" aria-pressed={valor.montadora===m.id} disabled={ocupado} onClick={()=>aoMudar({...valor,montadora:valor.montadora===m.id?"":m.id})}><Identidade item={m} tipo="montadora"/></button>)}{!dados.montadoras.length&&<small>Nenhuma montadora com vínculo aprovado neste universo.</small>}</div>
 <h3>Marcas de autopeças no ERP</h3><div className="ma-faceta-grade">{dados.marcas.map(m=><button key={m.id} type="button" aria-pressed={valor.marca===m.id} disabled={ocupado} onClick={()=>aoMudar({...valor,marca:valor.marca===m.id?"":m.id})}><Identidade item={m} tipo="marca"/></button>)}{!dados.marcas.length&&<small>Nenhuma marca cadastrada neste universo.</small>}</div>
 <div className="ma-faceta-cascata"><h3>Categorias e subcategorias</h3>{caminho.length>0&&<p>{caminho.map(n=>n.nome).join(" › ")}</p>}<ul>{dados.categorias.filter(n=>!n.pai_id||!ids.has(n.pai_id)).map(n=>ramo(n,new Set()))}</ul></div>
 <small>Nome textual quando o logotipo não possui mídia autorizada. Os ícones técnicos são ilustrativos. Filtrar não autoriza enriquecimento.</small>
 </section>;
}
