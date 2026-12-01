import assert from "node:assert/strict";
import {test} from "node:test";
import {avaliarCadastroControlado} from "./cadastro_controlado.ts";
import {MOBIS_LOJA_ID,blingEscritaNegadaPorPolitica} from "./mobis_politica.ts";

const produto_id="11111111-1111-4111-8111-111111111111",proposta_id="22222222-2222-4222-8222-222222222222",aprovador_id="33333333-3333-4333-8333-333333333333";
const identidade={loja_id:MOBIS_LOJA_ID,sku:"CI-TESTE",bling_id:"103",produto_id,espelho_bling_id:"103",espelho_produto_id:produto_id,espelho_situacao:"A",candidatos:[{bling_id:"103",sku:"CI-TESTE",situacao:"A" as const,gtin:null,estoque:0},{bling_id:"101",sku:"CI-TESTE",situacao:"E" as const,gtin:null,estoque:0}]};
const comum={loja_id:MOBIS_LOJA_ID,bling_id:"103",produto_id,proposta_id,versao:1,hash:"a".repeat(64)};
const revisao={...comum,aprovador_id,evidencia_ids:["documento-a","documento-b"],campos:{marca:"Marca Teste"}};
const proposta={...comum,operacao:"bling.produtos.alterar",campos:["marca"],depois:{marca:"Marca Teste"}};
test("identidade reconciliada e campos exatos podem seguir para revisão, nunca autorizam escrita por si",()=>{
  const r=avaliarCadastroControlado(identidade,revisao,proposta);
  assert.equal(r.elegivel_para_revisao,true);
  assert.equal(r.escrita_liberada,false);
  assert.equal(blingEscritaNegadaPorPolitica(MOBIS_LOJA_ID,proposta.operacao),true);
});
test("outro ativo, espelho antigo ou saldo histórico pendente bloqueiam",()=>{
  const x={...identidade.candidatos[0],bling_id:"104",sku:"OUTRO"};
  for(const i of [{...identidade,candidatos:[...identidade.candidatos,x]},{...identidade,espelho_bling_id:"101"},{...identidade,candidatos:[identidade.candidatos[0],{...identidade.candidatos[1],estoque:-1}]}]){
    assert.equal(avaliarCadastroControlado(i,revisao,proposta).elegivel_para_revisao,false);
  }
});
test("não permite alteração fiscal, custo, situação, SKU ou valores que não constam na revisão",()=>{
  for(const k of ["ncm","preco","custo","estoque","situacao","codigo","fornecedor","oem_ficticio"]){
    const campos={[k]:"X"};
    assert.equal(avaliarCadastroControlado(identidade,{...revisao,campos},{...proposta,campos:[k],depois:campos}).elegivel_para_revisao,false,k);
  }
  assert.equal(avaliarCadastroControlado(identidade,revisao,{...proposta,depois:{marca:"Outra"}}).elegivel_para_revisao,false);
  assert.equal(avaliarCadastroControlado(identidade,{...revisao,hash:"b".repeat(64)},proposta).elegivel_para_revisao,false);
  assert.equal(avaliarCadastroControlado(identidade,{...revisao,loja_id:aprovador_id},proposta).elegivel_para_revisao,false);
  assert.equal(avaliarCadastroControlado(identidade,{...revisao,evidencia_ids:["a","a"]},proposta).elegivel_para_revisao,false);
});
