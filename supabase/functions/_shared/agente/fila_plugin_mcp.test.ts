import {test} from "node:test";
import assert from "node:assert/strict";
import {idDoCiclo,donoMcp,enfileirarPluginMcp,concluirPluginMcp} from "./fila_plugin_mcp.ts";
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
test("conclusão exige vínculo, reserva vigente e evidência",async()=>{
 const {c,rows}=banco();const a=await enfileirarPluginMcp(c,loja,[id],autorizacao);
 const tarefa=rows.enriquecimento_tarefas[0];
 // A reserva transacional real é exercitada no PostgreSQL descartável.
 Object.assign(tarefa,{status:"reivindicada",lease_por:dono,lease_ate:new Date(agora.getTime()+30*60000).toISOString(),tentativas:1});
 const o={tarefa_id:a.tarefas[0].tarefa_id,tentativa:1,resultado:"propostas" as const};
 assert.ok("erro" in await concluirPluginMcp(c,loja,"mcp:k2",o,agora));
 tarefa.mcp_agente_autorizado="mcp:k2";
 assert.ok("erro" in await concluirPluginMcp(c,loja,dono,o,agora));
 tarefa.mcp_agente_autorizado=dono;
 assert.ok("erro" in await concluirPluginMcp(c,loja,dono,o,agora));
 rows.produto_enriquecimento.push({id:"e",loja_id:loja,produto_id:id,status:"a_confirmar",fonte:"documento",coletado_em:agora.toISOString()});
 const fim=await concluirPluginMcp(c,loja,dono,o,agora);assert.equal(fim.status,"concluida");assert.equal(fim.cadastro_homologado,false);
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
