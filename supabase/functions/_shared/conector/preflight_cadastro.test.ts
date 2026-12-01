import assert from "node:assert/strict";
import {test} from "node:test";
import {preflightCadastro} from "./preflight_cadastro.ts";
const item={item_id:"i",produto_id:"p",operacao:"bling.produtos.alterar",alvo:"103",campos:["marca"],antes:{marca:""},depois:{marca:"Marca Teste"},idempotency_key:"k"};
const espelho={id:"p",loja_id:"loja",bling_id:"103",sku:"CI-TESTE",situacao:"A"};
const ativo={id:103,codigo:"CI-TESTE",situacao:"A",marca:"",gtin:"",estoque:{saldoVirtualTotal:0}};
const antigo={id:101,codigo:"CI-TESTE",situacao:"E",gtin:"",estoque:{saldoVirtualTotal:0}};
function portas(registros:any[]=[ativo,antigo],local:any=espelho,porGtin:any[]=[]){
  const filtros:any[]=[];
  const q={select(){return q},eq(k:string,v:any){filtros.push([k,v]);return q},async maybeSingle(){return {data:local,error:null}}};
  return {filtros,dados:{from(t:string){assert.equal(t,"produtos");return q}},bling:{simulado:false,async ler(f:string,p:any){
    if(f==="bling.produtos.consultar")return {status:200,corpo:{data:registros.filter(x=>x.situacao===({2:"A",3:"I",4:"E"} as Record<number,string>)[p.criterio])}};
    if(f==="bling.produtos.confirmar")return {status:200,corpo:{data:registros.find(x=>String(x.id)===p.id)}};
    if(f==="bling.produtos.consultar_ativos")return {status:200,corpo:{data:porGtin}};
    throw Error("Não permitido: "+f);
  },async escrever(){throw Error("Preflight nunca escreve")}} as any};
}
test("preflight confere espelho escopado, histórico sem saldo e snapshot sem autorizar escrita",async()=>{
  const p=portas();const r=await preflightCadastro(p.bling,p.dados,"loja",item);
  assert.equal(r.pronto_para_revisao,true);assert.equal(r.escrita_liberada,false);
  assert.deepEqual(p.filtros,[["loja_id","loja"],["id","p"]]);
});
test("preflight impede alvo antigo, alteração concorrente, duplicata ativa ou saldo histórico",async()=>{
  for(const p of [portas(undefined,{...espelho,bling_id:"101"}),portas([{...ativo,marca:"Outra"},antigo]),portas([ativo,{...antigo,situacao:"A"}]),portas([ativo,{...antigo,estoque:{saldoVirtualTotal:-1}}])]){
    assert.equal((await preflightCadastro(p.bling,p.dados,"loja",item)).pronto_para_revisao,false);
  }
});
test("preflight recusa preço, snapshot incompleto, GTIN de outro ativo e simulação",async()=>{
  const p=portas();
  for(const it of [{...item,campos:["preco"],antes:{preco:1},depois:{preco:2}},{...item,antes:{}},{...item,campos:["gtin"],antes:{gtin:""},depois:{gtin:"123"}}]){
    assert.equal((await preflightCadastro(p.bling,p.dados,"loja",it)).pronto_para_revisao,false);
  }
  const g=portas(undefined,undefined,[{id:104}]);
  assert.equal((await preflightCadastro(g.bling,g.dados,"loja",{...item,campos:["gtin"],antes:{gtin:""},depois:{gtin:"7899526583783"}})).pronto_para_revisao,false);
  assert.equal((await preflightCadastro({...p.bling,simulado:true},p.dados,"loja",item)).pronto_para_revisao,false);
});
