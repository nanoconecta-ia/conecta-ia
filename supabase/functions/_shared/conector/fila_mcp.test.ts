import {test} from "node:test";
import assert from "node:assert/strict";
import {dadosSupabase} from "./dados.ts";
const rows:Record<string,Record<string,unknown>[]> = {
 produto_enriquecimento:[{id:"e1",loja_id:"A",produto_id:"p1",status:"a_confirmar",campo:"descricao_longa",valor:"Texto"},{id:"e2",loja_id:"B",produto_id:"p2",status:"a_confirmar",campo:"marca_peca",valor:"Outra"}],
 produtos:[{id:"p1",loja_id:"A",bling_id:"1",sku:"CI1",nome:"Peça",situacao:"A"},{id:"p2",loja_id:"B",bling_id:"2",sku:"CI2",situacao:"A"}],
 enriquecimento_tarefas:[{id:"t1",loja_id:"A",produto_id:"p1",tipo:"motor",status:"na_fila"},{id:"t2",loja_id:"A",produto_id:"p1",tipo:"outro",status:"na_fila"},{id:"t3",loja_id:"B",produto_id:"p2",tipo:"motor",status:"na_fila"}],
 produto_automacao:[{loja_id:"A",produto_id:"p1",pausado:true}]
};
function db(falha?:string, fixtures=rows){
 return {from(t:string){
   let data=[...(fixtures[t]??[])];
   let cols:string[]=[];
   const q={
    select(s:string){cols=s.split(",").map(v=>v.trim());return q;},
    eq(k:string,v:unknown){data=data.filter(x=>x[k]===v);return q;},
    in(k:string,v:unknown[]){data=data.filter(x=>v.includes(x[k]));return q;},
    order(){return q;},limit(n:number){data=data.slice(0,n);return q;},
    range(a:number,b:number){data=data.slice(a,b+1);return q;},
    then(resolve:(v:unknown)=>unknown){return Promise.resolve(resolve(falha===t?{error:{message:"offline"},data:null}:{error:null,data:data.map(x=>Object.fromEntries(cols.map(k=>[k,x[k]])))}));}
   };return q;
 }};
}
test("pendências preservam campo e incluem identidade da loja",async()=>{
 const r=await dadosSupabase(db(),"A").itensPendentes(50) as any[];
 assert.equal(r.length,1);assert.equal(r[0].campo,"descricao_longa");assert.equal(r[0].produto.sku,"CI1");assert.equal(r[0].produto.bling_id,"1");
});
test("pesquisa agrupa produto, respeita pausa e não inclui outra loja",async()=>{
 const r=await dadosSupabase(db(),"A").itensPendentes(10,"pesquisa") as any[];
 assert.equal(r.length,1);assert.equal(r[0].tarefas.length,2);assert.equal(r[0].elegivel,false);assert.equal(r[0].pausado,true);
});
test("falha de leitura não vira fila vazia",async()=>{
 await assert.rejects(dadosSupabase(db("produto_enriquecimento"),"A").itensPendentes(),/indisponível/);
 await assert.rejects(dadosSupabase(db("produto_automacao"),"A").itensPendentes(10,"pesquisa"),/indisponíveis/);
});

test("consulta exata por ID informa autorização e trava independentemente do limite da lista",async()=>{
 const fixtures={...rows,enriquecimento_tarefas:[...rows.enriquecimento_tarefas,
  {id:"mcp",loja_id:"A",produto_id:"p1",tipo:"mcp:cadastro:motor",status:"na_fila"}],
  produto_automacao:[],produto_travas:[] as Record<string,unknown>[]};
 const dados=dadosSupabase(db(undefined,fixtures),"A");
 const [r]=await dados.itensPendentes(1,"pesquisa","mcp") as any[];
 assert.deepEqual(r.tarefas.map((t:{id:string})=>t.id),["mcp"]);
 assert.equal(r.produto.bling_id,"1");
 assert.equal(r.autorizada_mcp,true);
 assert.equal(r.elegivel,true);
 assert.deepEqual(await dados.itensPendentes(1,"pesquisa","t3"),[]);
 assert.equal((await dados.itensPendentes(1,"pesquisa","t1") as any[])[0].autorizada_mcp,false);
 assert.equal((await dados.itensPendentes(1,"pesquisa","t1") as any[])[0].elegivel,false);
 fixtures.produto_travas.push({loja_id:"A",produto_id:"p1",estado:"bloqueado"});
 const [bloqueada]=await dados.itensPendentes(1,"pesquisa","mcp") as any[];
 assert.equal(bloqueada.travado,true);
 assert.equal(bloqueada.elegivel,false);
 await assert.rejects(dadosSupabase(db("produto_travas",fixtures),"A").itensPendentes(1,"pesquisa","mcp"),/indisponíveis/);
});
