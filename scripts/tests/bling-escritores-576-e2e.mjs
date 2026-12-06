// E2E real TS -> PostgreSQL descartável. ERP e cliente de leitura são simulados.
// Nunca acessar o Supabase hospedado ou Bling.
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {comReservaEspelho,varrerEspelhoProtegido,aplicarWebhookProtegido,cadastroEspelhoProtegido} from "../../supabase/functions/_shared/nano_lifecycle/escritores_protegidos.ts";
if(process.env.GITHUB_ACTIONS!=="true"||process.env.PGHOST!=="localhost"||process.env.PGDATABASE!=="conecta_teste"||process.env.PGPORT!=="5432"||process.env.PGUSER!=="postgres")throw Error("Somente banco descartável CI");
function sql(q,role="service_role"){
 return execFileSync("psql",["-X","-qAt","-h","127.0.0.1","-p","5432","-U","postgres","-d","conecta_teste","-v","ON_ERROR_STOP=1","-c","set role "+role,"-c",q],{encoding:"utf8",timeout:15000,env:{PATH:process.env.PATH,PGPASSWORD:"postgres",PGCONNECT_TIMEOUT:"5"}}).trim();
}
const lit=v=>v===null?"null":typeof v==="number"&&Number.isSafeInteger(v)?String(v):"'"+(typeof v==="string"?v:JSON.stringify(v)).replaceAll("'","''")+"'";
const spec={
 nano_lifecycle_reservar:[["p_loja","uuid"],["p_execucao","uuid"],["p_segundos","integer"]],
 nano_lifecycle_encerrar_reserva:[["p_loja","uuid"],["p_execucao","uuid"],["p_geracao","bigint"]],
 nano_lifecycle_gravar_espelho:[["p_loja","uuid"],["p_execucao","uuid"],["p_geracao","bigint"],["p_linhas","jsonb"]],
 nano_lifecycle_registrar_varredura:[["p_loja","uuid"],["p_execucao","uuid"],["p_geracao","bigint"],["p_grupos","jsonb"]],
 nano_lifecycle_cadastro_cas:[["p_loja","uuid"],["p_execucao","uuid"],["p_geracao","bigint"],["p_produto","uuid"],["p_bling_id","text"],["p_sku","text"],["p_antes","jsonb"],["p_patch","jsonb"]]
};
const admin={async rpc(nome,args){
 const a=Object.hasOwn(spec,nome)?spec[nome]:null;
 if(!a||Object.keys(args).length!==a.length||a.some(([k])=>!Object.hasOwn(args,k)))throw Error("RPC fora do contrato");
 try{return {data:JSON.parse(sql("select coalesce(to_jsonb(public."+nome+"("+a.map(([k,t])=>lit(args[k])+"::"+t).join(",")+")),'null'::jsonb)::text")),error:null}}
 catch(e){console.error("RPC CI recusada",nome,e.stderr?.toString().slice(0,200));return {data:null,error:"falha SQL"}}
}};
const L=randomUUID(),O=randomUUID(),P=randomUUID(),Q=randomUUID();
const SKU="CI001549",q=lit;
const lerPorBling=id=>JSON.parse(sql("select coalesce((select to_jsonb(p) from public.produtos p where loja_id="+q(L)+" and bling_id="+q(String(id))+"),'null'::jsonb)::text"));
const lerTodos=()=>JSON.parse(sql("select coalesce(jsonb_agg(to_jsonb(p) order by bling_id),'[]'::jsonb)::text from public.produtos p where loja_id="+q(L)));
const t0=Date.now(),antigo={id:100,codigo:SKU,nome:"Histórico",situacao:"E",gtin:"7899526583783",estoque:{saldoVirtualTotal:-1}};
const ativo={id:101,codigo:SKU,nome:"Jogo de parafusos",situacao:"A",marca:"Marca inicial",preco:99,estoque:{saldoVirtualTotal:3}};
let atualERP={...ativo},leituras=0;
const evento={id:randomUUID(),tipo:"produto",bling_id:"101",versao_origem:null,tentativas:0,payload:{evento:"product.updated"}};
const origemWebhook={detalhe:async id=>{leituras++;return id===101?atualERP:id===100?antigo:null},existente:async id=>lerPorBling(id)??undefined,agora:()=>t0+1000};
const origemSync={existentes:async()=>lerTodos(),listarPagina:async(_p,_l,g)=>({itens:g==="ativos"?[atualERP]:g==="excluidos"?[antigo]:[]}),detalhe:origemWebhook.detalhe,registrarErro:async()=>{},espera:async()=>{},agora:()=>t0};
const cadastroItem=id=>({produto_id:id,alvo:"101",operacao:"bling.produtos.alterar",campos:["marca"],depois:{marca:"Trim-Go Autoparts"}});
const bling={simulado:false,async ler(){leituras++;return {status:200,corpo:{data:atualERP}}}};
const db={from(t){
 assert.equal(t,"produtos");const filtros={};
 const query={select(){return query},eq(k,v){assert.ok(["loja_id","id","bling_id"].includes(k));filtros[k]=v;return query},
 async maybeSingle(){assert.equal(filtros.loja_id,L);const p=lerPorBling(filtros.bling_id);return {data:p?.id===filtros.id?p:null,error:null}},
 update(){throw Error("update direto proibido")}};
 return query;
}};
try{
 sql("insert into public.lojas(id,nome,slug) values ("+q(L)+",'CI escritores A',"+q("escritores-"+L)+"),("+q(O)+",'CI escritores B',"+q("escritores-"+O)+"); insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque,publicado,protegido_por_nf,gtin) values ("+q(P)+","+q(L)+",'100',"+q(SKU)+",'Histórico','A',99,-1,true,true,'7899526583783'),("+q(Q)+","+q(O)+",'101',"+q(SKU)+",'Outra loja','A',88,2,false,false,null); insert into public.nano_lifecycle_checkpoint(loja_id,habilitado) values ("+q(L)+",true)","postgres");
 const lock=randomUUID();
 let release,started;const hold=new Promise(r=>release=r),inicio=new Promise(r=>started=r);
 const primeira=comReservaEspelho(admin,L,lock,async()=>{started();await hold;return true});
 await inicio;
 try{
  assert.deepEqual(await varrerEspelhoProtegido(admin,L,randomUUID(),origemSync),{estado:"ocupado"});
  assert.deepEqual(await aplicarWebhookProtegido(admin,L,randomUUID(),evento,origemWebhook),{estado:"ocupado"});
  assert.deepEqual(await cadastroEspelhoProtegido(admin,L,randomUUID(),bling,db,cadastroItem(P),"confirmada"),{estado:"ocupado"});
  assert.equal(leituras,0);
 }finally{release()}
 assert.deepEqual(await primeira,{estado:"executado",resultado:true});
 console.log("ok E2E escritores #576: três caminhos disputam reserva SQL real sem ler ERP quando ocupada");
 const v=await varrerEspelhoProtegido(admin,L,randomUUID(),origemSync);
 assert.equal(v.estado,"executado",JSON.stringify(v));assert.equal(v.resultado.completo,true,JSON.stringify(v));
 const h=lerPorBling(100),a=lerPorBling(101);
 assert.equal(h.id,P);assert.equal(h.situacao,"E");assert.equal(h.publicado,false);assert.equal(h.protegido_por_nf,true);assert.equal(h.gtin,"7899526583783");
 assert.equal(a.situacao,"A");assert.equal(a.publicado,false);assert.equal(a.gtin,null);assert.equal(a.estoque,3);
 console.log("ok E2E escritores #576: A+E reconciliados por ID sem copiar histórico/publicação");
 atualERP={...ativo,estoque:{saldoVirtualTotal:4}};
 const wh=await aplicarWebhookProtegido(admin,L,randomUUID(),evento,origemWebhook);
 assert.equal(wh.estado,"executado",JSON.stringify(wh));assert.equal(wh.resultado.status,"aplicado");assert.equal(lerPorBling(101).estoque,4);
 atualERP={...atualERP,marca:"Trim-Go Autoparts"};
 const cs=await cadastroEspelhoProtegido(admin,L,randomUUID(),bling,db,cadastroItem(a.id),"confirmada");
 assert.equal(cs.estado,"executado",JSON.stringify(cs));assert.equal(cs.resultado.sincronizado,true,JSON.stringify(cs));assert.equal(cs.resultado.espelho_gravado,true);
 const final=lerPorBling(101);assert.equal(final.marca,"Trim-Go Autoparts");assert.equal(final.estoque,4);assert.equal(final.preco,99);assert.equal(final.publicado,false);assert.equal(final.sincronizado_em,lerPorBling(101).sincronizado_em);
 assert.equal(sql("select count(*) from public.produtos where id="+q(Q)+" and nome='Outra loja' and estoque=2"),"1");
 assert.equal(sql("select count(*) from public.produtos where loja_id="+q(L)+" and sku="+q(SKU)+" and situacao='A'"),"1");
 console.log("ok E2E escritores #576: webhook e CAS reais preservam identidade, saldo, preço e outra loja");
 const antigoFence=await admin.rpc("nano_lifecycle_cadastro_cas",{p_loja:L,p_execucao:lock,p_geracao:1,p_produto:a.id,p_bling_id:"101",p_sku:SKU,p_antes:{marca:final.marca,sincronizado_em:final.sincronizado_em},p_patch:{marca:"Obsoleta"}});
 assert.ok(antigoFence.error);assert.equal(lerPorBling(101).marca,"Trim-Go Autoparts");
 console.log("ok E2E escritores #576: geração antiga não sobrescreve confirmação");
}finally{
 // Desabilitar apenas a fixture criada neste banco efêmero; preservar evidências até descarte.
 sql("update public.nano_lifecycle_checkpoint set habilitado=false where loja_id="+q(L),"postgres");
}
