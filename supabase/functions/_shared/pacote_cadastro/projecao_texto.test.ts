import assert from "node:assert/strict";
import { test } from "node:test";
import { projetarTextoCadastro, conferirTextoEspelhado, type FatoPublico } from "./projecao_texto.ts";

const fatos: FatoPublico[] = [
  { tipo:"produto", texto:"Jogo de parafusos de cabeçote", evidencia_id:"ev-1" },
  { tipo:"marca", texto:"Marca Teste", evidencia_id:"ev-2" },
  { tipo:"composicao", texto:"18 parafusos & arruelas", evidencia_id:"ev-3" },
  { tipo:"oem", texto:"REF-TESTE", evidencia_id:"ev-4" },
];
test("gera texto técnico e SEO de fatos públicos, sem inventar aplicação ou liberar escrita", () => {
  const r = projetarTextoCadastro("123", fatos);
  assert.equal(r.campos_bling.nome, "Jogo de parafusos de cabeçote — Marca Teste");
  assert.match(r.campos_bling.descricao_complementar, /18 parafusos &amp; arruelas/);
  assert.match(r.campos_bling.descricao_complementar, /Referência OEM: REF-TESTE/);
  assert.ok(r.pendencias.includes("aplicacao"));
  assert.ok(!r.pendencias.includes("oem"));
  assert.ok(r.seo_conecta.palavras_chave.includes("REF-TESTE"));
  assert.equal(r.escrita_liberada, false);
  assert.deepEqual(Object.keys(r.campos_bling).sort(), ["descricao_complementar","descricao_curta","nome"]);
});
test("rejeita fonte vazia, HTML bruto, tipo privado e marca ambígua", () => {
  assert.throws(() => projetarTextoCadastro("123", [...fatos,{tipo:"oem",texto:"X",evidencia_id:""}]));
  assert.throws(() => projetarTextoCadastro("123", [...fatos,{tipo:"oem",texto:"<script>",evidencia_id:"x"}]));
  assert.throws(() => projetarTextoCadastro("123", [...fatos,{tipo:"custo",texto:"10",evidencia_id:"x"} as any]));
  assert.throws(() => projetarTextoCadastro("123", [...fatos,{tipo:"marca",texto:"Outra",evidencia_id:"x"}]));
});
test("confere ERP e espelho por ID e loja, sem liberar publicação", () => {
  const { campos_bling:c } = projetarTextoCadastro("123", fatos);
  const erp = {id:123,situacao:"A",nome:c.nome,descricaoCurta:c.descricao_curta,descricaoComplementar:c.descricao_complementar};
  const espelho = {loja_id:"loja-a",bling_id:"123",situacao:"A",...c};
  const ok = conferirTextoEspelhado("loja-a","123",c,erp,espelho);
  assert.equal(ok.sincronizado,true);
  assert.equal(ok.publicacao_liberada,false);
  assert.equal(conferirTextoEspelhado("loja-b","123",c,erp,espelho).sincronizado,false);
  assert.equal(conferirTextoEspelhado("loja-a","123",c,{...erp,id:456},espelho).sincronizado,false);
  assert.equal(conferirTextoEspelhado("loja-a","123",c,{...erp,situacao:"E"},espelho).sincronizado,false);
  assert.deepEqual(conferirTextoEspelhado("loja-a","123",c,erp,{...espelho,descricao_curta:"antiga"}).divergencias,["conecta:descricao_curta"]);
  assert.deepEqual(conferirTextoEspelhado("loja-a","123",c,{...erp,descricaoComplementar:"antiga"},espelho).divergencias,["bling:descricao_complementar"]);
});
