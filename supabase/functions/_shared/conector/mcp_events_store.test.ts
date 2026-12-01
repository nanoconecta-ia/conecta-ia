import {test} from "node:test";
import assert from "node:assert/strict";
import {chaveEventos,cifrarAssinatura,decifrarAssinatura,persistenciaEventos} from "./mcp_events_store.ts";
import {processarEventosMcp,proximaTentativa} from "./mcp_events_worker.ts";
import {EVENTO_ENRIQUECIMENTO,type AssinaturaEventos,type PortaEventos} from "./mcp_events.ts";
const now=Date.parse("2026-12-01T18:00:00Z"),iso=new Date(now).toISOString();
const a:AssinaturaEventos={id:"sub_"+"a".repeat(64),principal:{loja:"l1",usuario:"u1",credencial:"mcp:k1"},url:"https://receiver.example.com/private-callback",secret:"whsec_"+Buffer.alloc(32,8).toString("base64"),criada_em:now-1000,expira_em:now+3600000};
const tarefa="b6f64d7a-6de5-4dd1-874f-7e530754d118";
type Row=Record<string,any>;
function db(){
 const rows:Record<string,Row[]>={mcp_eventos_assinaturas:[],mcp_eventos_entregas:[],enriquecimento_tarefas:[]};let autorizado=true;
 const c={async rpc(){return {data:autorizado,error:null};},from(t:string){
  let fs:((r:Row)=>boolean)[]=[],lim=Infinity,patch:Row|null=null,add:Row|null=null,del=false,single=false,cols:string[]=[];
  const q={
   select(s:string){cols=s.split(",");return q;},eq(k:string,v:any){fs.push(r=>r[k]===v);return q;},
   lt(k:string,v:any){fs.push(r=>r[k]<v);return q;},gt(k:string,v:any){fs.push(r=>r[k]>v);return q;},
   lte(k:string,v:any){fs.push(r=>r[k]!=null&&r[k]<=v);return q;},gte(k:string,v:any){fs.push(r=>r[k]>=v);return q;},
   or(s:string){const x=s.match(/proxima_em\.lte\.([^)]*)/);if(!x)throw Error("filtro inesperado");fs.push(r=>r.estado==="pendente"&&r.proxima_em<=x[1]||r.estado==="enviando"&&r.lease_ate<=x[1]);return q;},
   order(){return q;},limit(n:number){lim=n;return q;},update(r:Row){patch=r;return q;},delete(){del=true;return q;},upsert(r:Row){add=r;return q;},maybeSingle(){single=true;return q;},
   then(resolve:(v:any)=>any){let rs=rows[t].filter(r=>fs.every(f=>f(r)));if(add){rs=[];if(!rows[t].some(r=>r.id===add!.id)){rows[t].push({...add});rs=[add];}}
    if(patch)rs.forEach(r=>Object.assign(r,patch));if(del)rows[t]=rows[t].filter(r=>!rs.includes(r));
    const data=rs.slice(0,lim).map(r=>Object.fromEntries(cols.map(k=>[k,r[k]])));
    return Promise.resolve(resolve({data:single?data[0]??null:data,error:null}));}
  };return q;
 }};return {c,rows,revogar:()=>autorizado=false};
}
test("AES-GCM protege URL e segredo, autentica principal e detecta adulteração",async()=>{
 const k=await chaveEventos(Buffer.alloc(32,1).toString("base64"));
 const cifra=await cifrarAssinatura(a,k),cifra2=await cifrarAssinatura(a,k);
 assert.notEqual(cifra,cifra2);assert.equal(cifra.includes(a.secret),false);assert.equal(cifra.includes(a.url),false);
 const r={id:a.id,loja_id:a.principal.loja,usuario_id:a.principal.usuario,credencial:a.principal.credencial,revisao:"r1",cifrado:cifra,criada_em:new Date(a.criada_em).toISOString(),expira_em:new Date(a.expira_em).toISOString()};
 assert.equal((await decifrarAssinatura(r,k)).secret,a.secret);
 await assert.rejects(decifrarAssinatura({...r,loja_id:"outra"},k));
 await assert.rejects(decifrarAssinatura(r,await chaveEventos(Buffer.alloc(32,2).toString("base64"))));
 await assert.rejects(chaveEventos("incorreta"));
});
test("persistência não grava segredo em claro; CAS, escopo e cancelamento",async()=>{
 const d=db(),s=persistenciaEventos(d.c,await chaveEventos(Buffer.alloc(32,1).toString("base64")));
 assert.equal(await s.salvar(a,null),true);assert.equal(await s.salvar(a,null),false);
 assert.equal(JSON.stringify(d.rows).includes(a.secret),false);
 const antiga=await s.obter(a.id,a.principal);assert.ok(antiga);
 assert.equal(await s.obter(a.id,{...a.principal,loja:"l2"}),null);
 assert.equal(await s.salvar({...a,expira_em:a.expira_em+5000},antiga),true);
 assert.equal(await s.salvar(a,antiga),false);
 await s.excluir(a.id,{...a.principal,loja:"l2"});assert.ok(await s.obter(a.id,a.principal));
 d.revogar();assert.equal(await s.autorizado(a.principal),false);
 await s.excluir(a.id,a.principal);assert.equal(await s.obter(a.id,a.principal),null);
});
async function ambiente(){
 const d=db(),s=persistenciaEventos(d.c,await chaveEventos(Buffer.alloc(32,1).toString("base64")));await s.salvar(a,null);
 let n=now,status=503;const posts:{body:string;id:string}[]=[];
 const p:PortaEventos={...s,agora:()=>n,urlPermitida:()=>true,async post(_u,body,h){posts.push({body,id:h["webhook-id"]});return {status,body:"{}"};}};
 d.rows.enriquecimento_tarefas.push({id:tarefa,loja_id:a.principal.loja,tipo:"mcp:cadastro",status:"na_fila"});
 d.rows.mcp_eventos_entregas.push({id:"e1",assinatura_id:a.id,loja_id:a.principal.loja,tarefa_id:tarefa,ocorreu_em:iso,estado:"pendente",tentativas:0,proxima_em:iso,lease_ate:null,lease_por:null});
 return {...d,p,posts,tempo:(x:number)=>n=x,status:(x:number)=>status=x};
}
test("outbox persiste retry, preserva eventId e só envia tarefa da loja",async()=>{
 const x=await ambiente();
 assert.equal((await processarEventosMcp(x.c,x.p)).repetir,1);
 assert.equal(x.rows.mcp_eventos_entregas[0].proxima_em,proximaTentativa(1,now));
 assert.equal((await processarEventosMcp(x.c,x.p)).recebidos,0);assert.equal(x.posts.length,1);
 x.tempo(now+31_000);x.status(200);assert.equal((await processarEventosMcp(x.c,x.p)).recebidos,1);
 assert.equal(x.posts[0].id,x.posts[1].id);assert.equal(JSON.parse(x.posts[1].body).name,EVENTO_ENRIQUECIMENTO);
 assert.equal((await processarEventosMcp(x.c,x.p)).recebidos,0);assert.equal(x.posts.length,2);
});
test("outbox encerra sem envio após revogação ou tarefa já consumida",async()=>{
 const x=await ambiente();x.revogar();assert.equal((await processarEventosMcp(x.c,x.p)).encerrados,1);assert.equal(x.posts.length,0);
 const y=await ambiente();y.rows.enriquecimento_tarefas[0].status="reivindicada";assert.equal((await processarEventosMcp(y.c,y.p)).encerrados,1);assert.equal(y.posts.length,0);
});
test("outbox encerra após cinco tentativas",async()=>{
 const x=await ambiente();let n=now;
 for(let i=1;i<=5;i++){x.tempo(n);await processarEventosMcp(x.c,x.p);n=Date.parse(proximaTentativa(i,n))+1;}
 assert.equal(x.rows.mcp_eventos_entregas[0].estado,"falhou");assert.equal(x.posts.length,5);
 assert.equal((await processarEventosMcp(x.c,x.p)).repetir,0);
});
