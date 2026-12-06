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
test("propostas MCP exigem resolução prévia pela reserva e nunca recaem em SKU",async()=>{
 const L="e8260000-0000-0000-0000-000000000001",P="e8261000-0000-0000-0000-000000000001",T="e8262000-0000-0000-0000-000000000001";
 const D="mcp:e8263000-0000-0000-0000-000000000001";
 let chamadas:string[]=[],consultas:string[]=[],filtros:Record<string,unknown>={},recusar=false;
 const c={from(t:string){
   consultas.push(t);assert.equal(t,"enriquecimento_tarefas");
   const q={select(){return q},eq(k:string,v:unknown){filtros[k]=v;return q},async maybeSingle(){return {data:{id:T,produto_id:P,mcp_sku_reservado:"CI1",mcp_bling_id_reservado:"123"},error:null}}};return q;
 },rpc:async(fn:string,a:Record<string,unknown>)=>{
   chamadas.push(fn);
   if(fn==="mcp_reservar_tarefa_individual"){
    assert.deepEqual(a,{p_loja:L,p_dono:D,p_tarefa:T,p_produto:P,p_sku:"CI1",p_tentativa:2,p_encerrar_bloqueado:false});
    return {data:recusar?{erro:"reserva vencida"}:{ok:true,tarefa_id:T,tentativa:2,produto:{id:P,sku:"CI1",bling_id:"123",situacao:"A"}},error:null};
   }
   assert.equal(fn,"mcp_propor_reserva");assert.equal(a.p_loja,L);assert.equal(a.p_dono,D);assert.equal(a.p_tarefa,T);assert.equal(a.p_tentativa,2);assert.equal((a.p_args as any).p_produto,P);
   return {data:{ok:true,gravadas:1},error:null};
 }};
 const e={tarefa_id:T,tentativa:2,produto_id:P,bling_id:"123",sku:"CI1",agente:"impostor"};
 const args={p_loja:L,p_produto:P,p_campo:"peso_kg",p_valor:"1",p_fonte:"documento",p_confianca:0.9};
 const proxy=adminPropostaMcp(c,L,D,e);
 assert.ok((await proxy.rpc("enriquecimento_propor",args)).error);assert.equal(chamadas.length,0);
 assert.deepEqual(await proxy.resolverProdutoReservado!(L,"CI1"),{id:P});
 assert.deepEqual(filtros,{loja_id:L,id:T,mcp_agente_autorizado:D,lease_por:D,status:"reivindicada",tentativas:2});
 for(const fn of ["enriquecimento_propor","codigo_propor","aplicacao_propor","imagem_propor","bula_propor","midia_privada_propor"])assert.equal((await proxy.rpc(fn,args)).error,null);
 assert.deepEqual(chamadas,["mcp_reservar_tarefa_individual",...Array(6).fill("mcp_propor_reserva")]);
 assert.ok((await proxy.rpc("enriquecimento_propor",{...args,p_produto:T})).error);
 assert.ok((await proxy.rpc("enriquecimento_propor",{...args,p_loja:T})).error);
 assert.ok((await proxy.rpc("imagem_decidir",args)).error);
 assert.ok((await proxy.rpc("publicar_produto",args)).error);
 for(const extra of [{tarefa_id:undefined},{tentativa:undefined},{tentativa:4},{produto_id:T},{bling_id:"999"}]){
  const p=adminPropostaMcp(c,L,D,{...e,...extra});
  assert.equal((await p.resolverProdutoReservado!(L,"CI1")).id,null);
  assert.ok((await p.rpc("enriquecimento_propor",args)).error);
 }
 assert.ok(consultas.every(t=>t==="enriquecimento_tarefas"));
 recusar=true;assert.equal((await proxy.resolverProdutoReservado!(L,"CI1")).id,null);
 assert.ok((await proxy.rpc("enriquecimento_propor",args)).error);
 assert.equal(adminPropostaMcp(c,L,null,{}),c);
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

test("META C2: contrato vem somente da reserva, operação versionada e nenhum downgrade",async()=>{
 const L="e8260000-0000-0000-0000-000000000001",P="e8261000-0000-0000-0000-000000000001",T="e8262000-0000-0000-0000-000000000001";
 const D="mcp:e8263000-0000-0000-0000-000000000001";
 let contrato:string|undefined, recusar=false;
 const propostas:Record<string,unknown>[]=[];
 const c={from(t:string){
   assert.equal(t,"enriquecimento_tarefas");
   const q={select(){return q},eq(){return q},async maybeSingle(){return {data:{id:T,produto_id:P,mcp_sku_reservado:"CI1",mcp_bling_id_reservado:"123"},error:null}}};return q;
 },rpc:async(fn:string,a:Record<string,unknown>)=>{
   if(fn==="mcp_reservar_tarefa_individual")return {data:recusar?{erro:"revogada"}:{ok:true,tarefa_id:T,tentativa:2,contrato_aplicacao:contrato,produto:{id:P,sku:"CI1",bling_id:"123",situacao:"A"}},error:null};
   assert.equal(fn,"mcp_propor_reserva");propostas.push(a);
   return {data:{ok:true,aplicacao_id:P,repetida:true,gravadas:0},error:null};
 }};
 const proxy=adminPropostaMcp(c,L,D,{tarefa_id:T,tentativa:2,produto_id:P,bling_id:"123",sku:"CI1",contrato_aplicacao:"meta-c2-recibo-v1"});
 const legado={p_loja:L,p_produto:P,p_modelo:"CI",p_fonte:"manual"};
 const novo={...legado,p_fonte_id:T,p_mercado:"BR",p_tipo_codigo:"oem",p_versao:"CI"};
 assert.equal(proxy.contratoAplicacaoEstruturada!(),false);
 assert.deepEqual(await proxy.resolverProdutoReservado!(L,"CI1"),{id:P});
 assert.equal(proxy.contratoAplicacaoEstruturada!(),false);
 assert.ok((await proxy.rpc("aplicacao_propor",novo)).error);
 assert.equal(propostas.length,0);
 contrato="meta-c2-recibo-v1";
 assert.deepEqual(await proxy.resolverProdutoReservado!(L,"CI1"),{id:P});
 assert.equal(proxy.contratoAplicacaoEstruturada!(),true);
 assert.ok((await proxy.rpc("aplicacao_propor",legado)).error);
 const r=await proxy.rpc("aplicacao_propor",novo);
 assert.equal(r.error,null);assert.equal(r.data?.repetida,true);
 assert.equal(propostas.length,1);
 assert.equal(propostas[0].p_operacao,"aplicacao_propor_meta_c2");
 assert.deepEqual(propostas[0].p_args,{...novo,p_bling_id:"123",p_sku:"CI1"});
 recusar=true;assert.equal((await proxy.resolverProdutoReservado!(L,"CI1")).id,null);
 assert.equal(proxy.contratoAplicacaoEstruturada!(),false);
 assert.ok((await proxy.rpc("aplicacao_propor",novo)).error);
 assert.equal(propostas.length,1);
});
