// Integração do código de produção com PostgreSQL descartável e reserva MCP real.
// Não usa Bling, OAuth externo, produção ou mock de persistência. Fixtures exclusivamente sintéticas.
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {criarPsql,lit} from "../conector/psql_cliente.testutil.ts";
import {proporAplicacao,proporCodigo,proporEnriquecimento,type AdminRpc} from "./escrita.ts";
import {adminPropostaMcp} from "../agente/fila_plugin_mcp.ts";

const banco=process.env.CONECTOR_TEST_DB;
const local=["localhost","127.0.0.1","::1"].includes(process.env.PGHOST??"localhost");
const skip=!local||!banco||!/^(t_[a-z0-9_]+|ci_tudo)$/.test(banco)
  ?"requer PostgreSQL local descartável t_* ou ci_tudo":false;

test("META integração: confronto físico, pausa depois da leitura, tentativa e persistência na reserva real", {skip}, async()=>{
 const db=criarPsql(banco!);
 const l=randomUUID(), p=randomUUID(), u=randomUUID(), k=randomUUID(), t=randomUUID();
 const outra=randomUUID(), outroProduto=randomUUID();
 const dono="mcp:"+k, sku="META-TESTE-ESCRITA";
 const hash=createHash("sha256").update(k).digest("hex");
 const consulta={sku,marca_veiculo:"Hyundai",modelo:"HR",motorizacao:"D4CB 2.5 16V Euro 5",
  ano_inicial:2013,ano_final:2017,tipo_ano:"comercializacao_brasil",regime:"importado",
  base:"versao_do_veiculo",fonte_tipo:"catalogo_fabricante",fonte_url:"https://fabricante.example/catalogo/fixture",
  fonte_data:"2026-10-30",tarefa_id:t,produto_id:p,tentativa:1,confianca:1};
 const contar=()=>Number(db.sql(`select count(*) from public.produto_aplicacoes where loja_id=${lit(l)} and produto_id=${lit(p)}`));
 const original=()=>db.json(`select jsonb_build_object('bling_id',bling_id,'sku',sku,'preco',preco,'estoque',estoque,'publicado',publicado,'situacao',situacao) from public.produtos where id=${lit(p)}`);
 const pausa=(v:boolean)=>db.sql(`insert into public.produto_automacao(loja_id,produto_id,pausado) values (${lit(l)},${lit(p)},${lit(v)}) on conflict(produto_id) do update set pausado=excluded.pausado`);
 let chamadas=0, pausarAntesDaRpc=false;
 // O cliente de leitura é o adaptador SQL existente. A escrita usa efetivamente service_role
 // e a RPC transacional do gateway. A contagem é apenas instrumentação do teste.
 const admin:AdminRpc={from:db.from,rpc:async(fn,args)=>{
  if(fn==="mcp_reservar_tarefa_individual"){
   try{
    const data=db.json(`set local role service_role; select public.mcp_reservar_tarefa_individual(${lit(args.p_loja)},${lit(args.p_dono)},${lit(args.p_tarefa)},${lit(args.p_produto)},${lit(args.p_sku)},${lit(args.p_tentativa)},${lit(args.p_encerrar_bloqueado)})`);
    return {data,error:null};
   }catch(e){return {data:null,error:{message:String(e)}}}
  }
  chamadas++;
  assert.equal(fn,"mcp_propor_reserva");
  if(pausarAntesDaRpc){pausarAntesDaRpc=false;pausa(true);}
  try {
   const data=db.json(`set local role service_role; select public.mcp_propor_reserva(${lit(args.p_loja)},${lit(args.p_dono)},${lit(args.p_tarefa)},${lit(args.p_tentativa)},${lit(args.p_operacao)},${lit(args.p_args)})`);
   return {data,error:null};
  } catch(e){return {data:null,error:{message:String(e)}};}
 }};
 const propor=async(e:Record<string,unknown>)=>await proporAplicacao(adminPropostaMcp(admin,l,dono,e),l,e) as {ok?:boolean;erro?:string;status?:string;nivel?:string;bloqueios?:{codigo:string}[]};
 try{
  db.sql(`insert into public.lojas(id,nome,slug,ativa) values
   (${lit(l)},'META fixture escrita',${lit("meta-escrita-"+l)},true),
   (${lit(outra)},'META fixture outra',${lit("meta-escrita-"+outra)},true);
   insert into public.usuarios_loja(loja_id,user_id,papel) values (${lit(l)},${lit(u)},'lojista');
   insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em)
   values (${lit(k)},${lit(l)},'Fixture local',${lit(hash)},array['propor'],${lit(u)},now()+interval '1 hour');
   insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque,publicado) values
   (${lit(p)},${lit(l)},'META-ERP-1',${lit(sku)},'Motor sintético','A',99,3,false),
   (${lit(outroProduto)},${lit(outra)},'META-ERP-1',${lit(sku)},'Outro motor sintético','A',44,2,false);
   insert into public.produto_enriquecimento(loja_id,produto_id,campo,valor,fonte,coletado_em,status)
   values (${lit(l)},${lit(p)},'espec:codigo_motor','"D4CB"'::jsonb,'Documento sintético',now(),'aprovado'),
    (${lit(l)},${lit(p)},'espec:valvulas','16'::jsonb,'Documento sintético',now(),'aprovado'),
    (${lit(l)},${lit(p)},'espec:norma_euro','"Euro 5"'::jsonb,'Documento sintético',now(),'aprovado'),
    (${lit(outra)},${lit(outroProduto)},'espec:valvulas','8'::jsonb,'Outro documento sintético',now(),'aprovado');
   insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,mcp_agente_autorizado,mcp_autorizado_por,mcp_autorizado_em)
   values (${lit(t)},${lit(l)},${lit(p)},'mcp:cadastro',${lit(dono)},${lit(u)},now());`);
  const antes=original();
  const reserva=db.json(`set local role service_role; select public.mcp_reservar_tarefa_individual(${lit(l)},${lit(dono)},${lit(t)},${lit(p)},${lit(sku)})`);
  assert.equal(reserva.ok,true,JSON.stringify(reserva));
  assert.equal(reserva.tentativa,1);
  const divergente=await propor({...consulta,motorizacao:"D4CB 2.5 8V Euro 3"});
  assert.match(divergente.erro??"",/divergência/);
  assert.ok(divergente.bloqueios?.some(b=>b.codigo==="valvulas_fisicas_divergentes"));
  assert.ok(divergente.bloqueios?.some(b=>b.codigo==="euro_fisico_divergente"));
  assert.equal(chamadas,0);
  assert.equal(contar(),0);

  pausa(true);
  const pausada=await propor(consulta);
  assert.ok(pausada.erro,"reserva pausada deve ser recusada antes de escrita");
  assert.equal(chamadas,0);
  assert.equal(contar(),0);
  pausa(false);

  // Interposição determinística: pausa é gravada DEPOIS da leitura no gateway e ANTES da RPC.
  // Não é teste de duas transações simultâneas; comprova revalidação na fronteira de persistência.
  pausarAntesDaRpc=true;
  const tardia=await propor(consulta);
  assert.ok(tardia.erro);
  assert.equal(chamadas,1);
  assert.equal(contar(),0);
  pausa(false);
  const errada=await propor({...consulta,tentativa:2});
  assert.ok(errada.erro);
  assert.equal(contar(),0);

  const correta=await propor(consulta);
  assert.equal(correta.ok,true,JSON.stringify(correta));
  assert.equal(correta.status,"a_confirmar");
  assert.equal(correta.nivel,"confirmavel");
  assert.equal(contar(),1);
  const gravada=db.json(`select jsonb_build_object('status',status,'mcp_tarefa_id',mcp_tarefa_id,'mcp_tentativa',mcp_tentativa,'mcp_agente',mcp_agente,'confianca',confianca) from public.produto_aplicacoes where produto_id=${lit(p)}`);
  assert.equal(gravada.status,"a_confirmar");
  assert.equal(gravada.mcp_tarefa_id,t);
  assert.equal(gravada.mcp_tentativa,1);
  assert.equal(gravada.mcp_agente,dono);
  assert.ok(gravada.confianca<=0.7);
  assert.equal(Number(db.sql(`select count(*) from public.produto_aplicacoes where produto_id=${lit(outroProduto)}`)),0);
  assert.deepEqual(original(),antes);
  const fim=db.json(`select jsonb_build_object('tentativas',tentativas,'status',status,'lease_ate',lease_ate) from public.enriquecimento_tarefas where id=${lit(t)}`);
  assert.equal(fim.tentativas,1);
  assert.equal(fim.status,"reivindicada");
  assert.equal(fim.lease_ate,reserva.prazo_em);
  // PR 577: o SKU exato agora pode identificar ativo e histórico.
  // A reserva aponta exclusivamente ao UUID e Bling ID do ativo.
  assert.equal(db.sql("select (to_regclass('public.produtos_loja_sku_ativo_uk') is not null)::text"),"true");
  const historico=randomUUID();
  db.sql(`insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,publicado)
    values (${lit(historico)},${lit(l)},'META-ERP-HIST',${lit(sku)},'Histórico sintético','E',false)`);
  const duplicado=await db.from("produtos").select("id").eq("loja_id",l).eq("sku",sku).maybeSingle();
  assert.equal(duplicado.data,null);
  assert.equal(duplicado.error?.code,"PGRST116");
  const e={...consulta,bling_id:"META-ERP-1"};
  const prop=(fn:typeof proporCodigo|typeof proporEnriquecimento|typeof proporAplicacao,args:Record<string,unknown>)=>
    fn(adminPropostaMcp(admin,l,dono,args),l,args) as Promise<{ok?:boolean;erro?:string;status?:string}>;
  const chamadasAntes=chamadas;
  for(const extra of [{produto_id:historico},{bling_id:"META-ERP-HIST"},{produto_id:outroProduto},{sku:"OUTRO"},{tarefa_id:undefined},{tentativa:undefined},{tentativa:2}]){
   for(const [fn,dados] of [[proporAplicacao,e],[proporCodigo,{...e,tipo:"fabricante",valor:"REF-FIXTURE",fonte:"Documento sintético"}],[proporEnriquecimento,{...e,campo:"peso_kg",valor:20,fonte:"Documento sintético"}]] as const){
    const neg=await prop(fn,{...dados,...extra});
    assert.ok(neg.erro,JSON.stringify(extra));
   }
  }
  assert.equal(chamadas,chamadasAntes);
  const segunda=await prop(proporAplicacao,{...e,modelo:"Bongo K2500",marca_veiculo:"Kia"});
  assert.equal(segunda.ok,true,JSON.stringify(segunda));
  const codigo=await prop(proporCodigo,{...e,tipo:"fabricante",valor:"REF-FIXTURE",fonte:"Documento sintético"});
  assert.equal(codigo.ok,true,JSON.stringify(codigo));
  const atributo=await prop(proporEnriquecimento,{...e,campo:"peso_kg",valor:20,fonte:"Documento sintético"});
  assert.equal(atributo.ok,true,JSON.stringify(atributo));
  assert.equal(contar(),2);
  for(const tab of ["produto_aplicacoes","produto_codigos","produto_enriquecimento"]){
   assert.equal(Number(db.sql(`select count(*) from public.${tab} where produto_id=${lit(historico)}`)),0);
   assert.equal(Number(db.sql(`select count(*) from public.${tab} where produto_id=${lit(p)} and status='a_confirmar' and mcp_tarefa_id=${lit(t)} and mcp_tentativa=1 and mcp_agente=${lit(dono)}`)),tab==="produto_aplicacoes"?2:1);
  }
  assert.deepEqual(original(),antes);
  const final=db.json(`select jsonb_build_object('tentativas',tentativas,'status',status,'lease_ate',lease_ate) from public.enriquecimento_tarefas where id=${lit(t)}`);
  assert.deepEqual(final,fim);

 }finally{
  db.sql(`delete from public.lojas where id in (${lit(l)},${lit(outra)})`);
 }
});
