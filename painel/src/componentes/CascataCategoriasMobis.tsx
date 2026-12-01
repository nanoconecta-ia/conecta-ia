export type RamoCategoriaMobis={nome:string;slug:string;total:number;filhos:RamoCategoriaMobis[]};
export function CascataCategoriasMobis({ramos,ativo,onEscolher}:{ramos:readonly RamoCategoriaMobis[];ativo:string;onEscolher:(slug:string)=>void}){
 const temAtivo=(r:RamoCategoriaMobis):boolean=>r.slug===ativo||r.filhos.some(temAtivo);
 const botao=(r:RamoCategoriaMobis,interno=false)=><button type="button" aria-pressed={ativo===r.slug} onClick={()=>onEscolher(r.slug)}>{interno?"Ver peças de "+r.nome:r.nome} <small>({r.total})</small></button>;
 return <ul className="ma-cascata-lista">{ramos.map(r=><li key={r.slug}>{r.filhos.length?<details open={temAtivo(r)||undefined}><summary>{r.nome}</summary>{r.total>0&&botao(r,true)}<CascataCategoriasMobis ramos={r.filhos} ativo={ativo} onEscolher={onEscolher}/></details>:r.total>0?botao(r):null}</li>)}</ul>;
}
