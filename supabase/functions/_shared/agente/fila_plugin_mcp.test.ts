import {test} from "node:test";
import assert from "node:assert/strict";
import {idDoCiclo,donoMcp,enfileirarPluginMcp,concluirPluginMcp,adminPropostaMcp} from "./fila_plugin_mcp.ts";
type Row=Record<string,any>;
const loja="a",outro="b",id="p1",dono="mcp:k1",agora=new Date("2026-12-01T17:00:00Z");
const autorizacao={agente:dono,usuario:"lojista-teste"};
function banco(){
 const rows:Record<string,Row[]>={produtos:[{id,loja_id:loja,bling_id:"123",sku:"CI1",nome:"Peça",situacao:"A",taxonomia_no_id:"no"},{id:"p2",loja_id:outro,bling_id:"456",sku:"CI2",situacao:"A"}],produto_automacao:[],produto_travas:[],enriquecimento_tarefas:[],produto_enriquecimento:[],produto_codigos:[],produto_aplicacoes:[]};
 const c={from(t:string){
   let filtros:((r:Row)=>boolean)[]=[],max=Infinity,ord:{k:string;asc:boolean}[]=[],patch:Row|null=null,novas:Row[]|null=null,head=false,cols:string[]=[];
   const q={
    select(s:string,o?:{head?:boolean}){cols=s.split(",");head=o?.head??false;return q;},
    eq(k:string,v:unknown){filtros.push(r=>r[k]===v);return q;},
    is(k:string,v:unknown){filtros.push(r=>r[k]===v);return q;},
    like(k:string,v:string){filtros.push(r=>String(r[k]).startsWith(v.replace(/%$/,"")));return q;},
    in(k:string,v:unknown[]){filtros.push(r=>v.includes(r[k]));return q;},
    lt(k:string,v:any){filtros.push(r=>r[k]<v);return q;},
    gt(k:string,v:any){filtros.push(r=>r[k]>v);return q;},
    gte(k:string,v:any){filtros.push(r=>r[k]>=v);return q;},
    lte(k:string,v:any){filtros.push(r=>r[k]!=null&&r[k]<=v);return q;},
    not(k:string,_op:string,v:any){filtros.push(r=>r[k]!==v&&r[k]!==undefined);return q;},
    or(s:string){const data=s.split("lease_ate.lte.")[1].replace(/\)$/,"");filtros.push(r=>r.status==="na_fila"||r.status==="reivindicada"&&r.lease_ate<=data);return q;},
    order(k:string,o?:{ascending?:boolean}){ord.push({k,asc:o?.ascending!==false});return q;},
    limit(n:number){max=n;return q;},
    update(o:Row){patch=o;return q;},
    upsert(o:Row[]){novas=o;return q;},
    then(resolve:(v:unknown)=>unknown){
      let r=rows[t].filter(x=>filtros.every(f=>f(x)));
      if(novas){r=[];for(const n of novas){if(!rows[t].some(x=>x.id===n.id)){const a={status:"na_fila",tentativas:0,lease_por:null,lease_ate:null,criado_em:agora.toISOString(),...n};rows[t].push(a);r.push(a);}}}
      if(patch)for(const x of r)Object.assign(x,patch);
      r.sort((a,b)=>{for(const o of ord){const n=String(a[o.k]).localeCompare(String(b[o.k]));if(n)return o.asc?n:-n;}return 0;});
      return Promise.resolve(resolve({error:null,count:r.length,data:head?null:r.slice(0,max).map(x=>Object.fromEntries(cols.map(k=>[k,x[k]])))}));
    }
   };return q;
 }};
 return {c,rows};
}
test("idempotência determinística e identidade de credencial",async()=>{
 assert.equal(await idDoCiclo(loja,id,null),await idDoCiclo(loja,id,null));
 assert.notEqual(await idDoCiclo(loja,id,null),await idDoCiclo(outro,id,null));
 assert.notEqual(await idDoCiclo(loja,id,null),await idDoCiclo(loja,id,"ciclo"));
 assert.equal(donoMcp({origem:"chat",mcpChaveId:"x"}),null);
 assert.equal(donoMcp({origem:"gateway_mcp",pairSessaoId:"x"}),"oauth:x");
});
test("clique repetido reutiliza tarefa e não cruza loja",async()=>{
 const {c,rows}=banco();
 const a=await enfileirarPluginMcp(c,loja,[id,"p2"],autorizacao);
 assert.equal(a.criadas,1);assert.equal(a.ignoradas.length,1);
 const b=await enfileirarPluginMcp(c,loja,[id],autorizacao);assert.equal(b.criadas,0);
 assert.equal(a.tarefas[0].tarefa_id,b.tarefas[0].tarefa_id);
 assert.equal(rows.enriquecimento_tarefas.length,1);
});
test("conclusão usa apenas a RPC transacional, sem aceitar evidência local",async()=>{
 const o={tarefa_id:"tarefa",tentativa:1,resultado:"propostas" as const};
 let chamadas=0;
 const c={rpc:async(fn:string,args:Record<string,unknown>)=>{
  chamadas++;assert.equal(fn,"mcp_concluir_reserva");assert.deepEqual(args,{p_loja:loja,p_dono:dono,p_tarefa:o.tarefa_id,p_tentativa:1,p_resultado:"propostas"});
  return {data:{erro:"Nenhuma proposta vinculada."},error:null};
 }};
 assert.deepEqual(await concluirPluginMcp(c,loja,dono,o),{erro:"Nenhuma proposta vinculada."});assert.equal(chamadas,1);
});
test("escrita de proposta usa somente a identidade autenticada e tentativa; falha sem fallback",async()=>{
 let chamadas=0;
 const args={p_loja:loja,p_produto:id,p_campo:"peso_kg",p_valor:"1",p_fonte:"documento",p_confianca:0.9};
 const c={from:()=>{throw new Error("não consultar aqui")},rpc:async(fn:string,e:Record<string,unknown>)=>{
  chamadas++;assert.equal(fn,"mcp_propor_reserva");assert.deepEqual(e,{p_loja:loja,p_dono:dono,p_tarefa:"tarefa",p_tentativa:2,p_operacao:"enriquecimento_propor",p_args:args});
  return {data:{erro:"reserva vencida"},error:null};
 }};
 const proxy=adminPropostaMcp(c,loja,dono,{tarefa_id:"tarefa",tentativa:2,agente:"impostor"});
 assert.ok((await proxy.rpc("enriquecimento_propor",args)).error);
 assert.equal(chamadas,1);assert.ok((await proxy.rpc("publicar_produto",args)).error);assert.equal(chamadas,1);
 assert.equal(adminPropostaMcp(c,loja,null,{}),c);
});
test("proposta com identidade explícita exige correspondência e reserva completa antes da RPC",async()=>{
 const produto_id="f51e5e2f-7c97-4e73-a31b-f78f2f848ed5";
 const tarefa_id="7b72af55-c076-4c59-91f0-bde7266d4d6b";
 const entrada={produto_id,tarefa_id,tentativa:1,sku:"CI1"};
 const args={p_loja:loja,p_produto:produto_id,p_campo:"peso_kg",p_valor:"1",p_fonte:"documento",p_confianca:0.9};
 let chamadas=0;
 const c={from:()=>{throw new Error("não consultar aqui")},rpc:async(fn:string,e:Record<string,unknown>)=>{
  chamadas++;assert.equal(fn,"mcp_propor_reserva");
  assert.deepEqual(e,{p_loja:loja,p_dono:dono,p_tarefa:tarefa_id,p_tentativa:1,p_operacao:"enriquecimento_propor",p_args:args});
  return {data:{ok:true,gravadas:1},error:null};
 }};
 for(const e of [{...entrada,produto_id:"invalido"},{...entrada,produto_id:tarefa_id},{...entrada,tarefa_id:undefined},{...entrada,tentativa:0}]){
  assert.ok((await adminPropostaMcp(c,loja,dono,e).rpc("enriquecimento_propor",args)).error);
 }
 assert.ok((await adminPropostaMcp(c,loja,null,entrada).rpc("enriquecimento_propor",args)).error);
 assert.ok((await adminPropostaMcp(c,loja,dono,entrada).rpc("enriquecimento_propor",{...args,p_loja:outro})).error);
 assert.equal(chamadas,0);
 assert.equal((await adminPropostaMcp(c,loja,dono,entrada).rpc("enriquecimento_propor",args)).data.gravadas,1);
 assert.equal(chamadas,1);
});
test("pausa e trava impedem enfileirar; agente diferente não recebe tarefa",async()=>{
 const {c,rows}=banco();rows.produto_automacao.push({loja_id:loja,produto_id:id,pausado:true});
 assert.equal((await enfileirarPluginMcp(c,loja,[id],autorizacao)).criadas,0);
 rows.produto_automacao.length=0;rows.produto_travas.push({loja_id:loja,produto_id:id,estado:"bloqueado"});
 assert.equal((await enfileirarPluginMcp(c,loja,[id],autorizacao)).criadas,0);rows.produto_travas.length=0;
 await enfileirarPluginMcp(c,loja,[id],autorizacao);
 const b=await enfileirarPluginMcp(c,loja,[id],{agente:"mcp:k2",usuario:autorizacao.usuario});
 assert.equal(b.tarefas.length,0);assert.equal(b.ignoradas.length,1);
 assert.equal(rows.enriquecimento_tarefas[0].mcp_agente_autorizado,dono);
});
test("autorização ausente é recusada antes de consultar o banco",async()=>{
 const {c}=banco();
 await assert.rejects(()=>enfileirarPluginMcp(c,loja,[id],undefined as never),/Autorização individual/);
});
test("clique redireciona tarefa antiga nunca iniciada, sem novo ID nem perda da receita",async()=>{
 const {c,rows}=banco();rows.enriquecimento_tarefas.push({id:"antiga",loja_id:loja,produto_id:id,tipo:"bomba-oleo",provedor_preferido:"integrado",status:"na_fila",tentativas:0,lease_ate:null,lease_por:null,criado_em:agora.toISOString()});
 const a=await enfileirarPluginMcp(c,loja,[id],autorizacao);assert.equal(a.criadas,0);assert.equal(a.tarefas[0].tarefa_id,"antiga");assert.equal(rows.enriquecimento_tarefas.length,1);assert.equal(rows.enriquecimento_tarefas[0].tipo,"mcp:cadastro:bomba-oleo");
 assert.equal(rows.enriquecimento_tarefas[0].mcp_agente_autorizado,dono);
});
