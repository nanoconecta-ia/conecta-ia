import {test} from "node:test";
import assert from "node:assert/strict";
import {TIPO_MCP, idDoCiclo,donoMcp,podeReservar,enfileirarPluginMcp,reivindicarPluginMcp,concluirPluginMcp} from "./fila_plugin_mcp.ts";
type Row=Record<string,any>;
import {criarEvento} from "../conector/mcp_events.ts";
import {tratarMcp, type PortasGateway} from "../conector/gateway.ts";
import {nomeParaLlm} from "../conector/registro.ts";
const loja="a",outro="b",id="p1",dono="mcp:k1",agora=new Date("2026-12-01T17:00:00Z");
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
    async maybeSingle(){
     const r=rows[t].filter(x=>filtros.every(f=>f(x)));
     return {data:r.length===1?r[0]:null,error:null};
    },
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
 const a=await enfileirarPluginMcp(c,loja,[id,"p2"]);
 assert.equal(a.criadas,1);assert.equal(a.ignoradas.length,1);
 const b=await enfileirarPluginMcp(c,loja,[id]);assert.equal(b.criadas,0);
 assert.equal(a.tarefas[0].tarefa_id,b.tarefas[0].tarefa_id);
 assert.equal(rows.enriquecimento_tarefas.length,1);
});
test("reserva não consome duas vezes e conclusão exige evidência",async()=>{
 const {c,rows}=banco();const fila=await enfileirarPluginMcp(c,loja,[id]);
 const tarefa=fila.tarefas[0].tarefa_id;
 const a=await reivindicarPluginMcp(c,loja,dono,tarefa,agora);
 assert.equal(a.vazio,false);assert.equal(a.tentativa,1);
 const b=await reivindicarPluginMcp(c,loja,dono,tarefa,agora);assert.equal(a.tarefa_id,b.tarefa_id);
 assert.equal((await reivindicarPluginMcp(c,loja,"mcp:k2",tarefa,agora)).vazio,true);
 const o={tarefa_id:a.tarefa_id!,tentativa:1,resultado:"propostas" as const};
 assert.ok("erro" in await concluirPluginMcp(c,loja,"mcp:k2",o,agora));
 assert.ok("erro" in await concluirPluginMcp(c,loja,dono,o,agora));
 rows.produto_enriquecimento.push({id:"e",loja_id:loja,produto_id:id,status:"a_confirmar",fonte:"documento",coletado_em:agora.toISOString()});
 const fim=await concluirPluginMcp(c,loja,dono,o,agora);assert.equal(fim.status,"concluida");assert.equal(fim.cadastro_homologado,false);
});
test("pausa e trava impedem enfileirar; lease vencida pode ser retomada",async()=>{
 const {c,rows}=banco();rows.produto_automacao.push({loja_id:loja,produto_id:id,pausado:true});
 assert.equal((await enfileirarPluginMcp(c,loja,[id])).criadas,0);
 rows.produto_automacao.length=0;rows.produto_travas.push({loja_id:loja,produto_id:id,estado:"bloqueado"});
 assert.equal((await enfileirarPluginMcp(c,loja,[id])).criadas,0);rows.produto_travas.length=0;
 const fila=await enfileirarPluginMcp(c,loja,[id]);
 const tarefa=fila.tarefas[0].tarefa_id;
 const a=await reivindicarPluginMcp(c,loja,dono,tarefa,agora);
 const b=await reivindicarPluginMcp(c,loja,"mcp:k2",tarefa,new Date(agora.getTime()+31*60000));
 assert.equal(a.tarefa_id,b.tarefa_id);assert.equal(b.tentativa,2);
 assert.equal(podeReservar({id:"t",produto_id:id,tipo:TIPO_MCP,status:"na_fila",tentativas:3,lease_ate:null,lease_por:null,criado_em:""},agora),false);
});

test("clique redireciona tarefa antiga nunca iniciada, sem novo ID nem perda da receita",async()=>{
 const {c,rows}=banco();rows.enriquecimento_tarefas.push({id:"antiga",loja_id:loja,produto_id:id,tipo:"bomba-oleo",provedor_preferido:"integrado",status:"na_fila",tentativas:0,lease_ate:null,lease_por:null,criado_em:agora.toISOString()});
 const a=await enfileirarPluginMcp(c,loja,[id]);assert.equal(a.criadas,0);assert.equal(a.tarefas[0].tarefa_id,"antiga");assert.equal(rows.enriquecimento_tarefas.length,1);assert.equal(rows.enriquecimento_tarefas[0].tipo,"mcp:cadastro:bomba-oleo");
 const b=await reivindicarPluginMcp(c,loja,dono,"antiga",agora);assert.equal(b.tarefa_id,"antiga");
});

test("evento reserva apenas a tarefa indicada e chega à proposta pendente do produto do espelho",async()=>{
 const {c,rows}=banco();
 rows.produtos.push({id:"p3",loja_id:loja,bling_id:"789",sku:"CI3",situacao:"A"});
 const fila=await enfileirarPluginMcp(c,loja,[id,"p3"]);
 const [tarefaA,tarefaB]=fila.tarefas.map(t=>t.tarefa_id);
 const tarefaOutraLoja=(await enfileirarPluginMcp(c,outro,["p2"])).tarefas[0].tarefa_id;
 // A tem reserva vigente com a mesma credencial antes da chegada do evento B.
 await reivindicarPluginMcp(c,loja,dono,tarefaA);
 const evento=await criarEvento(tarefaB,Date.now());
 const rpc=async(nome:string,args:Record<string,unknown>)=>{
  if(nome==="enriquecimento_propor")rows.produto_enriquecimento.push({
   id:"proposta",loja_id:args.p_loja,produto_id:args.p_produto,status:"a_confirmar",
   fonte:args.p_fonte,coletado_em:new Date().toISOString(),
  });
  return {data:null,error:null};
 };
 const portas:PortasGateway={
  validarChave:async()=>({chave_id:"k1",loja_id:loja,criada_por:"u1",nome:"teste",escopos:["leitura","propor"]}),
  limite:async()=>true,
  contexto:()=>({origem:"gateway_mcp",lojaId:loja,userId:"u1",admin:{...c,rpc},rpc} as Awaited<ReturnType<PortasGateway["contexto"]>>),
 };
 const chamar=async(nome:string,args:unknown)=>{
  const resposta=await tratarMcp({metodo:"POST",cabecalhos:{authorization:"Bearer cia_mcp_"+"a".repeat(43)},
   corpo:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:nomeParaLlm(nome),arguments:args}})},portas);
  const result=JSON.parse(resposta.corpo).result;
  return {erro:result.isError,dados:JSON.parse(result.content[0].text)};
 };
 const reivindicar="conecta.enriquecimento.reivindicar";
 assert.equal((await chamar(reivindicar,{})).erro,true);
 assert.equal((await chamar(reivindicar,{tarefa_id:"-".repeat(36)})).erro,true);
 assert.equal((await chamar(reivindicar,{tarefa_id:tarefaOutraLoja})).dados.vazio,true);

 rows.produto_automacao.push({loja_id:loja,produto_id:"p3",pausado:true});
 assert.equal((await chamar(reivindicar,evento.data)).dados.vazio,true);
 rows.produto_automacao.length=0;
 rows.produto_travas.push({loja_id:loja,produto_id:"p3",estado:"bloqueado"});
 assert.equal((await chamar(reivindicar,evento.data)).dados.vazio,true);
 rows.produto_travas.length=0;
 assert.equal(rows.enriquecimento_tarefas.find(t=>t.id===tarefaB)?.tentativas,0);

 const {dados:reserva}=await chamar(reivindicar,evento.data);
 assert.equal(reserva.tarefa_id,tarefaB);
 assert.equal(reserva.produto.id,"p3");
 assert.equal(reserva.produto.bling_id,"789");
 assert.equal((await chamar(reivindicar,evento.data)).dados.tentativa,1);

 const produtoAntes=structuredClone(rows.produtos);
 const proposta=await chamar("conecta.enriquecimento.propor",{sku:reserva.produto.sku,campo:"peso_kg",valor:"2",fonte:"Ficha sintética"});
 assert.equal(proposta.dados.status,"a_confirmar");
 assert.equal(rows.produto_enriquecimento[0].produto_id,reserva.produto.id);
 const fim=await chamar("conecta.enriquecimento.concluir",{tarefa_id:reserva.tarefa_id,tentativa:reserva.tentativa,resultado:"propostas"});
 assert.equal(fim.dados.tarefa_id,tarefaB);
 assert.equal(fim.dados.propostas_registradas,1);
 assert.equal(fim.dados.cadastro_homologado,false);
 assert.equal(rows.enriquecimento_tarefas.find(t=>t.id===tarefaA)?.status,"reivindicada");
 assert.deepEqual(rows.produtos,produtoAntes);
});

test("NF-e permite propor no SKU ativo com histórico excluído e bloqueia conflito",async()=>{
 const {c,rows}=banco();
 rows.produtos.push({id:"historico",loja_id:loja,bling_id:"456",sku:"CI1",situacao:"E"});
 const fila=await enfileirarPluginMcp(c,loja,[id]);
 const tarefa=fila.tarefas[0].tarefa_id;
 await reivindicarPluginMcp(c,loja,dono,tarefa);

 const documento="12345678000199";
 const nota={id:10,tipo:0,situacao:5,chaveAcesso:"311212"+documento+"0".repeat(24),
  contato:{id:90,numeroDocumento:documento},itens:[{codigo:"COD-DO-DISTRIBUIDOR",tipo:"P"}]};
 const produtos=[{id:123,codigo:"CI1",marca:"Marca X",situacao:"A"},{id:456,codigo:"CI1",situacao:"E"}];
 const fornecedor={id:90};
 const vinculos=[{produto:{id:123},fornecedor,codigo:"COD-DO-DISTRIBUIDOR"},
  {produto:{id:456},fornecedor,codigo:"COD-DO-DISTRIBUIDOR"}];
 const auditoria:unknown[]=[];
 const rpc=async(nome:string,args:Record<string,unknown>)=>{
  if(nome==="enriquecimento_propor") rows.produto_enriquecimento.push({
   id:"proposta",loja_id:args.p_loja,produto_id:args.p_produto,status:"a_confirmar",
   fonte:args.p_fonte,coletado_em:new Date().toISOString(),
  });
  if(nome==="agente_chamada_registrar") auditoria.push(args);
  return {data:null,error:null};
 };
 const portas:PortasGateway={
  validarChave:async()=>({chave_id:"k1",loja_id:loja,criada_por:"u1",nome:"teste",escopos:["leitura","propor"]}),
  limite:async()=>true,
  contexto:()=>({origem:"gateway_mcp",lojaId:loja,userId:"u1",admin:{...c,rpc},rpc,
   dados:{produtoPorSku:async(_sku:string,ativo:boolean)=>ativo?rows.produtos[0]:null},
   bling:{async ler(f:string,a:{id?:string;criterio?:number}){
    if(f==="bling.nfe.conferir")return {status:200,corpo:{data:nota}};
    if(f==="bling.produtos.fornecedores.conferir")return {status:200,corpo:{data:vinculos}};
    if(f==="bling.produtos.consultar")return {status:200,corpo:{data:produtos.filter(p=>p.situacao===({2:"A",3:"I",4:"E"} as Record<number,string>)[a.criterio!])}};
    if(f==="bling.produtos.confirmar")return {status:200,corpo:{data:produtos.find(p=>String(p.id)===a.id)}};
    throw Error("Leitura não prevista");
   }},
  } as unknown as Awaited<ReturnType<PortasGateway["contexto"]>>),
 };
 const chamar=async(nome:string,entrada:unknown)=>{
  const r=await tratarMcp({metodo:"POST",cabecalhos:{authorization:"Bearer cia_mcp_"+"a".repeat(43)},
   corpo:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:nomeParaLlm(nome),arguments:entrada}})},portas);
  const result=JSON.parse(r.corpo).result;
  assert.doesNotMatch(r.corpo,/COD-DO-DISTRIBUIDOR|12345678000199/);
  return JSON.parse(result.content[0].text);
 };
 const nfe={nota_id:"10",codigo_item:"COD-DO-DISTRIBUIDOR"};
 const conferir=()=>chamar("bling.produtos.consultar",{sku:"CI1",nfe});
 const propor=()=>chamar("conecta.enriquecimento.propor",{sku:"CI1",campo:"peso_kg",valor:"2",fonte:"Ficha técnica sintética",
  reserva_nfe:{tarefa_id:tarefa,tentativa:1,nfe}});

 nota.situacao=2;
 assert.equal((await conferir()).motivo,"nfe_entrada_autorizada_nao_confirmada");
 assert.match((await propor()).erro,/Identidade fiscal/);
 nota.situacao=5;
 vinculos.push({produto:{id:789},fornecedor,codigo:nfe.codigo_item});
 assert.equal((await conferir()).motivo,"codigo_do_emitente_sem_vinculo_univoco_ao_ativo");
 vinculos.pop();
 produtos[1].situacao="A";
 assert.equal((await conferir()).motivo,"identidade_ativa_ou_espelho_divergente");
 produtos[1].situacao="E";

 const identidade=await conferir();
 assert.equal(identidade.enriquecimento_pendente_liberado,true);
 assert.equal(identidade.marca,"Marca X");
 assert.equal(identidade.historicos_preservados,1);
 rows.produto_automacao.push({loja_id:loja,produto_id:id,pausado:true});
 assert.match((await propor()).erro,/Reserva inválida/);
 rows.produto_automacao.length=0;
 assert.equal((await propor()).status,"a_confirmar");
 assert.equal(rows.produto_enriquecimento.length,1);
 assert.equal(rows.produto_enriquecimento[0].produto_id,id);
 assert.equal(rows.produtos.find(p=>p.id==="historico")?.situacao,"E");
 assert.ok(auditoria.length>0);
 assert.doesNotMatch(JSON.stringify(auditoria),/COD-DO-DISTRIBUIDOR|12345678000199/);
});
