import {test} from "node:test";
import assert from "node:assert/strict";
import {comReservaEspelho,varrerEspelhoProtegido,aplicarWebhookProtegido,cadastroEspelhoProtegido} from "./escritores_protegidos.ts";
const L="e5760000-0000-0000-0000-000000000001",A="e5761000-0000-0000-0000-000000000001",B="e5761000-0000-0000-0000-000000000002";
const agora=Date.parse("2026-12-05T10:00:00Z");
const evento={id:"evento",tipo:"produto" as const,bling_id:"123",versao_origem:null,tentativas:0,payload:{evento:"product.updated" as const}};
function fixture(){
 let dono:string|null=null,geracao=0,liberar=true;
 const chamadas:{nome:string,args:Record<string,unknown>}[]=[];
 const admin={async rpc(nome:string,args:Record<string,unknown>){
  chamadas.push({nome,args});
  if(nome==="nano_lifecycle_reservar"){
   if(dono)return {data:{estado:"ocupado"},error:null};
   dono=String(args.p_execucao);return {data:{estado:"reservado",geracao:++geracao},error:null};
  }
  assert.equal(args.p_loja,L);assert.equal(args.p_execucao,dono);assert.equal(args.p_geracao,geracao);
  if(nome==="nano_lifecycle_encerrar_reserva"){if(liberar)dono=null;return {data:liberar,error:null}}
  if(nome==="nano_lifecycle_gravar_espelho")return {data:(args.p_linhas as unknown[]).length,error:null};
  if(nome==="nano_lifecycle_registrar_varredura")return {data:{estado:"registrada",candidatos:[]},error:null};
  if(nome==="nano_lifecycle_cadastro_cas")return {data:false,error:null};
  throw Error("RPC inesperada");
 }};
 return {admin,chamadas,semLiberar:()=>{liberar=false}};
}
const leitura={detalhe:async(id:number)=>({id,codigo:"SKU",situacao:"A",marca:"Teste"}),existente:async()=>undefined,agora:()=>agora};
test("reserva compartilhada: webhook e cadastro não leem ERP enquanto varredura detém loja",async()=>{
 const f=fixture();let leituras=0;
 let sair!:()=>void,entrou!:()=>void;
 const bloqueio=new Promise<void>(r=>sair=r), inicio=new Promise<void>(r=>entrou=r);
 const a=comReservaEspelho(f.admin,L,A,async()=>{entrou();await bloqueio;return "ok"});
 await inicio;
 const w=await aplicarWebhookProtegido(f.admin,L,B,evento,{...leitura,detalhe:async id=>{leituras++;return leitura.detalhe(id)}});
 const c=await cadastroEspelhoProtegido(f.admin,L,B,{simulado:false,ler:async()=>{leituras++;throw Error("não chamar")}} as any,{from:()=>{leituras++;throw Error("não chamar")}}, {produto_id:"p",alvo:"123",operacao:"bling.produtos.alterar"} as any,"confirmada");
 assert.deepEqual(w,{estado:"ocupado"});assert.deepEqual(c,{estado:"ocupado"});assert.equal(leituras,0);
 sair();assert.deepEqual(await a,{estado:"executado",resultado:"ok"});
});
test("varredura e webhook gravam por RPC com a geração reservada",async()=>{
 const f=fixture();
 const item={id:123,codigo:"SKU",nome:"Teste",situacao:"A"};
 const a=await varrerEspelhoProtegido(f.admin,L,A,{existentes:async()=>[],listarPagina:async(_p,_l,g)=>({itens:g==="ativos"?[item]:[]}),detalhe:async()=>item,registrarErro:async()=>{},espera:async()=>{},agora:()=>agora});
 assert.equal(a.estado,"executado");if(a.estado==="executado")assert.equal(a.resultado.completo,true);
 const b=await aplicarWebhookProtegido(f.admin,L,B,evento,leitura);assert.equal(b.estado,"executado");if(b.estado==="executado")assert.equal(b.resultado.status,"aplicado");
 const gravacoes=f.chamadas.filter(x=>x.nome==="nano_lifecycle_gravar_espelho");
 assert.deepEqual(gravacoes.map(x=>x.args.p_geracao),[1,2]);assert.ok(gravacoes.every(x=>!Object.hasOwn((x.args.p_linhas as any[])[0],"publicado")));
});
test("webhook de exclusão obsoleto e ID divergente falham sem escrever nem liberar às cegas",async()=>{
 for(const [ev,origem] of [[{...evento,tipo:"inativacao" as const},leitura],[evento,{...leitura,detalhe:async()=>({id:999,situacao:"A"})}]] as const){
  const f=fixture();const r=await aplicarWebhookProtegido(f.admin,L,A,ev,origem);
  assert.deepEqual(r,{estado:"reconciliar"});assert.deepEqual(f.chamadas.map(x=>x.nome),["nano_lifecycle_reservar"]);
 }
});
test("liberação incerta não confirma execução; operação não confirmada não adquire reserva",async()=>{
 const f=fixture();f.semLiberar();assert.deepEqual(await comReservaEspelho(f.admin,L,A,async()=>true),{estado:"reconciliar"});
 const antes=f.chamadas.length;
 assert.deepEqual(await cadastroEspelhoProtegido(f.admin,L,B,undefined,{from:()=>{throw Error("não chamar")}},{} as any,"pendente"),{estado:"reconciliar"});
 assert.equal(f.chamadas.length,antes);
});
test("cadastro confirmado usa CAS por RPC e nunca update direto quando snapshot recusado",async()=>{
 const f=fixture();const row={id:"p",loja_id:L,bling_id:"123",sku:"SKU",situacao:"A",sincronizado_em:"2026-12-01T00:00:00Z",marca:null};
 const db={from(t:string){assert.equal(t,"produtos");const q={select(){return q},eq(){return q},async maybeSingle(){return {data:row,error:null}},update(){throw Error("escrita direta proibida")}};return q}};
 const item={produto_id:"p",alvo:"123",operacao:"bling.produtos.alterar",campos:["marca"],depois:{marca:"Teste"}};
 const r=await cadastroEspelhoProtegido(f.admin,L,A,{simulado:false,ler:async()=>({status:200,corpo:{data:{id:123,codigo:"SKU",situacao:"A",marca:"Teste"}}})} as any,db,item as any,"confirmada");
 assert.equal(r.estado,"executado");if(r.estado==="executado"){assert.equal(r.resultado.sincronizado,false);assert.equal(r.resultado.espelho_gravado,false)}
 const cas=f.chamadas.find(x=>x.nome==="nano_lifecycle_cadastro_cas");assert.ok(cas);assert.deepEqual(cas.args.p_patch,{marca:"Teste"});assert.deepEqual(cas.args.p_antes,{sincronizado_em:row.sincronizado_em,marca:null});
});

test("CAS com resposta incerta não encerra reserva nem confirma gravação",async()=>{
 const f=fixture();const original=f.admin.rpc;f.admin.rpc=async(nome,args)=>{
  if(nome==="nano_lifecycle_cadastro_cas"){f.chamadas.push({nome,args});return {data:null,error:"transporte"}}
  return original(nome,args);
 };
 const row={id:"p",loja_id:L,bling_id:"123",sku:"SKU",situacao:"A",sincronizado_em:"2026-12-01T00:00:00Z",marca:null};
 const db={from(){const q={select(){return q},eq(){return q},async maybeSingle(){return {data:row,error:null}},update(){throw Error("escrita direta proibida")}};return q}};
 const item={produto_id:"p",alvo:"123",operacao:"bling.produtos.alterar",campos:["marca"],depois:{marca:"Teste"}};
 const r=await cadastroEspelhoProtegido(f.admin,L,A,{simulado:false,ler:async()=>({status:200,corpo:{data:{id:123,codigo:"SKU",situacao:"A",marca:"Teste"}}})} as any,db,item as any,"confirmada");
 assert.deepEqual(r,{estado:"reconciliar"});assert.ok(!f.chamadas.some(x=>x.nome==="nano_lifecycle_encerrar_reserva"));
});
