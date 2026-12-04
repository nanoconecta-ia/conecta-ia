import {test} from "node:test";
import assert from "node:assert/strict";
import {dadosSupabase} from "./dados.ts";
const rows:Record<string,Record<string,unknown>[]> = {
 produto_enriquecimento:[{id:"e1",loja_id:"A",produto_id:"p1",status:"a_confirmar",campo:"descricao_longa",valor:"Texto",mcp_tarefa_id:"t1",mcp_tentativa:1,fonte:"documento",confianca:0.8,coletado_em:"2026-12-03T20:00:00Z"},{id:"e2",loja_id:"B",produto_id:"p2",status:"a_confirmar",campo:"marca_peca",valor:"Outra"}],
 produtos:[{id:"p1",loja_id:"A",bling_id:"1",sku:"CI1",nome:"Peça",situacao:"A"},{id:"p2",loja_id:"B",bling_id:"2",sku:"CI2",situacao:"A"}],
 enriquecimento_tarefas:[{id:"t1",loja_id:"A",produto_id:"p1",tipo:"motor",status:"na_fila"},{id:"t2",loja_id:"A",produto_id:"p1",tipo:"outro",status:"na_fila"},{id:"t3",loja_id:"B",produto_id:"p2",tipo:"motor",status:"na_fila"}],
 produto_automacao:[{loja_id:"A",produto_id:"p1",pausado:true}]
};
function db(falha?:string){
 return {from(t:string){
   let data=[...(rows[t]??[])];
   let cols:string[]=[];
   const q={
    select(s:string){cols=s.split(",").map(v=>v.trim());return q;},
    eq(k:string,v:unknown){data=data.filter(x=>x[k]===v);return q;},
    in(k:string,v:unknown[]){data=data.filter(x=>v.includes(x[k]));return q;},
    order(){return q;},limit(n:number){data=data.slice(0,n);return q;},
    range(a:number,b:number){data=data.slice(a,b+1);return q;},
    async maybeSingle(){return falha===t||data.length>1?{error:{message:"offline ou ambíguo"},data:null}:{error:null,data:data[0]?Object.fromEntries(cols.map(k=>[k,data[0][k]])):null};},
    then(resolve:(v:unknown)=>unknown){return Promise.resolve(resolve(falha===t?{error:{message:"offline"},data:null}:{error:null,data:data.map(x=>Object.fromEntries(cols.map(k=>[k,x[k]])))}));}
   };return q;
 }};
}
test("pendências preservam campo e incluem identidade da loja",async()=>{
 const r=await dadosSupabase(db(),"A").itensPendentes(50) as any[];
 assert.equal(r.length,1);assert.equal(r[0].campo,"descricao_longa");assert.equal(r[0].produto.sku,"CI1");assert.equal(r[0].produto.bling_id,"1");assert.equal(r[0].mcp_tarefa_id,"t1");assert.equal(r[0].mcp_tentativa,1);assert.equal(r[0].status,"a_confirmar");assert.equal(r[0].fonte,"documento");assert.equal(r[0].confianca,0.8);assert.equal(r[0].coletado_em,"2026-12-03T20:00:00Z");
});
test("pesquisa agrupa produto, respeita pausa e não inclui outra loja",async()=>{
 const r=await dadosSupabase(db(),"A").itensPendentes(10,"pesquisa") as any[];
 assert.equal(r.length,1);assert.equal(r[0].tarefas.length,2);assert.equal(r[0].elegivel,false);assert.equal(r[0].pausado,true);
});
test("falha de leitura não vira fila vazia",async()=>{
 await assert.rejects(dadosSupabase(db("produto_enriquecimento"),"A").itensPendentes(),/indisponível/);
 await assert.rejects(dadosSupabase(db("produto_automacao"),"A").itensPendentes(10,"pesquisa"),/indisponíveis/);
});

test("limite nao esconde ativos atras de excluidos e pausados",async()=>{
 const p=rows.produtos.length,t=rows.enriquecimento_tarefas.length;
 try{
  rows.produtos.push({id:"ex",loja_id:"A",bling_id:"3",sku:"EX",situacao:"E"},{id:"ok",loja_id:"A",bling_id:"4",sku:"OK",situacao:"A"});
  rows.enriquecimento_tarefas.push({id:"te",loja_id:"A",produto_id:"ex",status:"na_fila"},{id:"to",loja_id:"A",produto_id:"ok",status:"na_fila"});
  const r=await dadosSupabase(db(),"A").itensPendentes(1,"pesquisa") as any[];
  assert.equal(r.length,1);assert.equal(r[0].produto.id,"ok");assert.equal(r[0].elegivel,true);
 }finally{rows.produtos.length=p;rows.enriquecimento_tarefas.length=t;}
});

test("consulta de travas distingue pausa, exclusão, identidade e autorização preliminar",async()=>{
 const p=rows.produtos.length;
 try{
  rows.produtos.push({id:"ex",loja_id:"A",bling_id:"3",sku:"EX",situacao:"E"},{id:"ok",loja_id:"A",bling_id:"4",sku:"OK",situacao:"A"},{id:"aus",loja_id:"A",bling_id:"5",sku:"AUS",situacao:"ausente"});
  const d=dadosSupabase(db(),"A");
  const pausa=await d.travas({produtoId:"p1"}) as any;
  assert.equal(pausa.estado,"bloqueado");assert.equal(pausa.estado_trava,"liberado_propostas");assert.equal(pausa.pausado,true);assert.equal(pausa.elegivel_preliminar,false);
  for(const sku of ["EX","AUS"]){const r=await d.travas({sku}) as any;assert.equal(r.estado,"bloqueado");assert.equal(r.elegivel_preliminar,false);assert.ok(r.bloqueios.includes("produto_nao_ativo"));}
  const ok=await d.travas({produtoId:"ok",sku:"OK"}) as any;
  assert.equal(ok.estado,"liberado_propostas");assert.equal(ok.elegivel_preliminar,true);assert.match(ok.aviso,/não concede autorização/);
  for(const entrada of [{produtoId:"p2"},{produtoId:"ok",sku:"EX"},{produtoId:"inexistente"}]){const r=await d.travas(entrada) as any;assert.ok(r.erro);assert.equal(r.elegivel_preliminar,false);}
  for(const tabela of ["produtos","produto_automacao","produto_travas"]){const r=await dadosSupabase(db(tabela),"A").travas({sku:"OK"}) as any;assert.ok(r.erro);assert.equal(r.elegivel_preliminar,false);}
 }finally{rows.produtos.length=p;}
});
