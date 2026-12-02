/** Rascunho local de navegação, não autorização, não reserva e não fila de execução. */
export type TelaContexto="fila"|"catalogo";
export type ContextoRecuperavel={versao:1;salvoEm:number;busca:string;filtro:string;modo:"texto"|"oem";lote:1|10|25|50;produtos:string[];ficha:string|null;tarefas:{produto:string;id:string}[]};
export type ArmazemContexto=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ttl=7*24*60*60*1000;
const uid=(v:unknown):v is string=>typeof v==="string"&&UUID.test(v);
const filtros=["todos","sem_categoria","incompletos","inativos","sem_no"];
export function chaveContexto(usuario:string|undefined,loja:string,tela:TelaContexto){
 return uid(usuario)&&uid(loja)?`conecta:contexto-local:v1:${usuario}:${loja}:${tela}`:null;
}
export function normalizarContexto(valor:unknown,agora=Date.now()):ContextoRecuperavel|null{
 if(!valor||typeof valor!=="object")return null;
 const v=valor as Partial<ContextoRecuperavel>;
 if(v.versao!==1||typeof v.salvoEm!=="number"||!Number.isFinite(v.salvoEm)||v.salvoEm>agora||agora-v.salvoEm>ttl||!Array.isArray(v.produtos))return null;
 const produtos=[...new Set(v.produtos.filter(uid))].slice(0,100);
 const ficha=uid(v.ficha)?v.ficha:null;
 const tarefas=Array.isArray(v.tarefas)?v.tarefas.filter(t=>t&&uid(t.produto)&&uid(t.id)&&(produtos.includes(t.produto)||t.produto===ficha)).slice(0,101).map(t=>({produto:t.produto,id:t.id})):[];
 return {versao:1,salvoEm:v.salvoEm,busca:typeof v.busca==="string"?v.busca.slice(0,80):"",filtro:filtros.includes(v.filtro??"")?v.filtro!:"todos",modo:v.modo==="oem"?"oem":"texto",lote:v.lote===1||v.lote===25||v.lote===50?v.lote:10,produtos,ficha,tarefas};
}
export function lerContexto(a:ArmazemContexto|null,chave:string|null,agora=Date.now()){
 if(!a||!chave)return null;
 try{const raw=a.getItem(chave);if(!raw)return null;const c=normalizarContexto(JSON.parse(raw),agora);if(!c)a.removeItem(chave);return c;}catch{return null;}
}
export function gravarContexto(a:ArmazemContexto|null,chave:string|null,entrada:Omit<ContextoRecuperavel,"versao"|"salvoEm">,agora=Date.now()){
 if(!a||!chave)return null;
 const c=normalizarContexto({...entrada,versao:1,salvoEm:agora},agora);
 try{if(!c)return null;a.setItem(chave,JSON.stringify(c));return c;}catch{return null;}
}
export function apagarContexto(a:ArmazemContexto|null,chave:string|null){try{if(!a||!chave)return false;a.removeItem(chave);return true;}catch{return false;}}
export function reconciliarContexto(c:ContextoRecuperavel,atuais:readonly {id:string;situacao:string|null|undefined;tarefa?:string}[]){
 const mapa=new Map(atuais.map(p=>[p.id,p]));
 const produtos=c.produtos.filter(id=>mapa.get(id)?.situacao==="A");
 const ficha=c.ficha&&mapa.has(c.ficha)?c.ficha:null;
 const tarefasAlteradas=c.tarefas.filter(t=>mapa.get(t.produto)?.tarefa!==t.id).length;
 return {produtos,ficha,omitidos:c.produtos.length-produtos.length,tarefasAlteradas};
}
