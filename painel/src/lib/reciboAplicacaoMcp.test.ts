import {test} from "node:test";
import assert from "node:assert/strict";
import {conferirReciboAplicacao} from "./reciboAplicacaoMcp.ts";
const i={lojaId:"L",produtoId:"P",aplicacaoId:"A",tarefaId:"T",tentativa:1};
const entrada={produto_id:"P",tentativa:1,fonte_id:"F",versao:"Versão CI",mercado:"BR",localizador:"Manual CI"};
const saida={aplicacao_id:"A",status:"a_confirmar",aprovacao_automatica:false,fonte_conteudo_verificado:false,finalidade_fonte:{fonte_id:"F",estado:"classificacao_a_confirmar",canal:"epc_oem",categoria:"tecnica_a_atestar",prova_aplicacao:false,homologada:false,conteudo_verificado:false}};
const linha={loja_id:"L",tarefa_id:"T",ferramenta:"conecta.aplicacao.evidencia",decisao:"permitida",entrada,saida};
test("recibo C2 apresenta classificação P1 apenas do vínculo exato",()=>{
 const r=conferirReciboAplicacao([linha],i);
 assert.equal(r?.finalidade?.canal,"epc_oem");assert.equal(r?.versao,"Versão CI");
 for(const x of [{...linha,loja_id:"outra"},{...linha,tarefa_id:"outra"},{...linha,entrada:{...entrada,produto_id:"outra"}},{...linha,entrada:{...entrada,tentativa:2}},{...linha,saida:{...saida,aplicacao_id:"outra"}},{...linha,saida:{...saida,aprovacao_automatica:true}}])assert.equal(conferirReciboAplicacao([x],i),null);
 assert.equal(conferirReciboAplicacao([linha,linha],i),null);
 assert.equal(conferirReciboAplicacao([],i),null);
});
test("recibo histórico sem P1 ou com classificação inconsistente não afirma prova",()=>{
 for(const f of [undefined,{...saida.finalidade_fonte,fonte_id:"outra"},{...saida.finalidade_fonte,homologada:true},{...saida.finalidade_fonte,prova_aplicacao:true}]){
  assert.equal(conferirReciboAplicacao([{...linha,saida:{...saida,finalidade_fonte:f}}],i)?.finalidade,null);
 }
});
