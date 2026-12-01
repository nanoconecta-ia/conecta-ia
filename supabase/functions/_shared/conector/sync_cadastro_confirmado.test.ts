import assert from "node:assert/strict";
import {test} from "node:test";
import {sincronizarEspelhoCadastro} from "./sync_cadastro_confirmado.ts";

const item={item_id:"i",produto_id:"p",operacao:"bling.produtos.alterar",alvo:"103",campos:["marca","descricao_curta"],antes:{marca:"",descricao_curta:""},depois:{marca:"Marca Teste",descricao_curta:"Ficha"},idempotency_key:"k"};
const base={id:"p",loja_id:"loja",bling_id:"103",sku:"CI-TESTE",situacao:"A",sincronizado_em:"2026-12-01",marca:null,descricao_curta:null,preco:10,estoque:4,publicado:false};
const erp={id:103,codigo:"CI-TESTE",situacao:"A",marca:"Marca Teste",descricaoCurta:"Ficha"};
function portas(row:any={...base},produto:any=erp,conflito=false){
  const updates:any[]=[];
  let leituras=0;
  const bling={simulado:false,async ler(){leituras++;return{status:200,corpo:{data:produto}}}} as any;
  const db={from(t:string){
    assert.equal(t,"produtos");
    let patch:any=null;
    const filtros:any[]=[];
    const q={select(){return q},update(v:any){patch=v;return q},eq(k:string,v:any){filtros.push([k,v]);return q},is(k:string,v:any){filtros.push([k,v]);return q},async maybeSingle(){
      if(!row||filtros.some(([k,v])=>row[k]!==v))return{data:null,error:null};
      if(patch){if(conflito)return{data:null,error:null};updates.push(patch);row={...row,...patch};}
      return{data:{...row},error:null};
    }};
    return q;
  }};
  return{bling,db,updates,atual:()=>row,leituras:()=>leituras};
}
test("sincroniza apenas campos aprovados confirmados pelo ERP e mantém dados protegidos",async()=>{
  const p=portas();const r=await sincronizarEspelhoCadastro(p.bling,p.db,"loja",item,"confirmada");
  assert.equal(r.sincronizado,true);assert.equal(r.espelho_gravado,true);assert.equal(r.publicacao_liberada,false);
  assert.deepEqual(p.updates,[{descricao_curta:"Ficha",marca:"Marca Teste"}]);assert.equal(p.atual().estoque,4);assert.equal(p.atual().preco,10);assert.equal(p.atual().publicado,false);assert.equal(p.leituras(),2);
  const novamente=await sincronizarEspelhoCadastro(p.bling,p.db,"loja",item,"confirmada");assert.equal(novamente.sincronizado,true);assert.equal(novamente.espelho_gravado,false);assert.equal(p.updates.length,1);
});
test("recusa operação não confirmada, identidade errada ou valores divergentes no Bling",async()=>{
  for(const [p,estado] of [[portas(),"desconhecida"],[portas({...base,bling_id:"101"}),"confirmada"],[portas({...base,sku:null}),"confirmada"],[portas(undefined,{...erp,marca:"Outra"}),"confirmada"],[portas(undefined,{...erp,situacao:"E"}),"confirmada"]] as const){
    const r=await sincronizarEspelhoCadastro(p.bling,p.db,"loja",item,estado);assert.equal(r.sincronizado,false);assert.equal(p.updates.length,0);
  }
});
test("recusa campo financeiro e alteração concorrente do espelho",async()=>{
  const p=portas();assert.equal((await sincronizarEspelhoCadastro(p.bling,p.db,"loja",{...item,campos:["preco"],depois:{preco:3}},"confirmada")).sincronizado,false);
  assert.equal(p.updates.length,0);
  const c=portas(undefined,undefined,true);assert.equal((await sincronizarEspelhoCadastro(c.bling,c.db,"loja",item,"confirmada")).sincronizado,false);assert.equal(c.updates.length,0);
});
