import assert from "node:assert/strict";
import {test} from "node:test";
import {acaoAprovacoes} from "./acoes.ts";
import {MOBIS_LOJA_ID} from "./mobis_politica.ts";
const proposta_id="11111111-1111-4111-8111-111111111111",produto_id="22222222-2222-4222-8222-222222222222";
const hash="a".repeat(64);
const item={item_id:"i",produto_id,operacao:"bling.produtos.alterar",alvo:"103",campos:["marca"],antes:{marca:"Antiga"},depois:{marca:"Nova"},idempotency_key:"k"};
const humano={userId:"humano",lojaId:MOBIS_LOJA_ID};
const corpo={acao:"executar_cadastro_real",proposta_id,versao:1,hash};
function ambiente(flag=true,conflito=false,espelhoFalha=false){
  let produto={id:103,codigo:"CI-TESTE",situacao:"A",marca:"Antiga",gtin:"",estoque:{saldoVirtualTotal:0}};
  let row:any={id:produto_id,loja_id:MOBIS_LOJA_ID,bling_id:"103",sku:"CI-TESTE",situacao:"A",marca:"Antiga",sincronizado_em:"2026-12-01"};
  const passos:string[]=[],patches:unknown[]=[];
  const db={from(t:string){
    let patch:any=null;const filtros:any[]=[];
    const q={select(){return q},eq(k:string,v:any){filtros.push([k,v]);return q},is(k:string,v:any){filtros.push([k,v]);return q},update(v:any){patch=v;return q},async maybeSingle(){
      if(t==="agente_propostas")return {data:{versao:1,hash,estado:"aprovada"},error:null};
      assert.equal(t,"produtos");
      if(filtros.some(([k,v])=>row[k]!==v))return{data:null,error:null};
      if(patch){if(espelhoFalha)return{data:null,error:null};row={...row,...patch};passos.push("espelho");}
      return{data:{...row},error:null};
    }};return q;
  }};
  const bling={simulado:false,escritaLigada:true,async ler(op:string,args:any){
    if(op==="bling.produtos.consultar"){
      const registros=args.criterio===2?[produto,...(conflito?[{...produto,id:104}]:[])]:[];
      return{status:200,corpo:{data:registros}};
    }
    if(op==="bling.produtos.confirmar")return {status:200,corpo:{data:{...produto,id:Number(args.id)}}};
    if(op==="bling.produtos.consultar_ativos")return{status:200,corpo:{data:[]}};
    throw Error(op);
  },async chamar(op:string,args:any){
    assert.equal(op,item.operacao);assert.equal(args.id,"103");assert.deepEqual(args.corpo,{marca:"Nova"});
    patches.push(args.corpo);produto={...produto,...args.corpo};passos.push("PATCH");return{status:200,corpo:{data:{id:103}}};
  }} as any;
  const rpc=async(fn:string,args:any)=>{
    passos.push(fn);
    if(fn==="agente_proposta_validar"||fn==="agente_proposta_iniciar_execucao")return{data:[item],error:null};
    if(fn==="agente_operacao_abrir")return{data:"op",error:null};
    if(fn==="agente_proposta_finalizar")return{data:"executada",error:null};
    return{data:null,error:null};
  };
  return {deps:{rpc,dados:db,blingLeitura:bling,blingEscrita:bling,cadastroMobisReal:flag},passos,patches,espelho:()=>row};
}
test("body não liga escrita; hash divergente e colisão bloqueiam antes do PATCH",async()=>{
  const a=ambiente(false);assert.equal((await acaoAprovacoes({...corpo,cadastroMobisReal:true},humano,a.deps)).status,403);assert.equal(a.patches.length,0);
  const b=ambiente();assert.equal((await acaoAprovacoes({...corpo,hash:"b".repeat(64)},humano,b.deps)).status,409);assert.equal(b.patches.length,0);
  const c=ambiente(true,true);assert.equal((await acaoAprovacoes(corpo,humano,c.deps)).status,409);assert.equal(c.patches.length,0);assert.ok(!c.passos.includes("agente_proposta_iniciar_execucao"));
});
test("fluxo unitário com portas em memória: aprovação, preflight, PATCH restrito, confirmação e espelho",async()=>{
  const a=ambiente();const r=await acaoAprovacoes(corpo,humano,a.deps);assert.equal(r.status,200,JSON.stringify(r.corpo));
  const rel=r.corpo.relatorio as any;
  assert.equal(rel.itens[0].estado,"confirmada");assert.equal(rel.espelho_cadastro.sincronizado,true);assert.equal(a.patches.length,1);assert.equal(a.espelho().marca,"Nova");
  assert.ok(a.passos.indexOf("agente_operacao_marcar_enviada")<a.passos.indexOf("PATCH"));assert.ok(a.passos.indexOf("agente_operacao_fechar")<a.passos.indexOf("espelho"));
});
test("falha do espelho após ERP confirmado não repete PATCH",async()=>{
  const a=ambiente(true,false,true);const r=await acaoAprovacoes(corpo,humano,a.deps);assert.equal(r.status,200);
  const rel=r.corpo.relatorio as any;assert.equal(rel.itens[0].estado,"confirmada");assert.equal(rel.espelho_cadastro.sincronizado,false);assert.equal(a.patches.length,1);
});
