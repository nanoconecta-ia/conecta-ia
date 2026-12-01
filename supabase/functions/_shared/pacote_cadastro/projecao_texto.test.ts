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

test("intercâmbio direto mantém a marca física e separa busca técnica de SEO comercial", () => {
  const r = projetarTextoCadastro("123", fatos, [
    {marca:"Concorrente A",codigo:"ALT-001",relacao:"equivalencia_validada",evidencia_ids:["a","b"]},
    {marca:"Concorrente B",codigo:"ALT-002",relacao:"referencia_cruzada",evidencia_ids:["c"]},
  ]);
  assert.equal(r.campos_bling.nome,"Jogo de parafusos de cabeçote — Marca Teste");
  assert.match(r.campos_bling.descricao_complementar,/Equivalência validada: Concorrente A — ALT-001/);
  assert.match(r.campos_bling.descricao_complementar,/Referência cruzada \(não implica equivalência\): Concorrente B — ALT-002/);
  assert.deepEqual(r.referencias_busca_tecnica.map(i=>i.codigo),["ALT-001"]);
  assert.ok(!r.seo_conecta.palavras_chave.includes("Concorrente A"));
  assert.equal(r.escrita_liberada,false);
  assert.throws(()=>projetarTextoCadastro("123",fatos,[{marca:"A",codigo:"X",relacao:"equivalencia_validada",evidencia_ids:["a","a"]}]));
});

test("aplicações com período fechado entram nas duas descrições; texto principal sem HTML", () => {
  const app = {montadora:"Kia",modelo:"Sorento",versao:"Versão teste",motor:"D4CB",mercado:"BR",ano_inicial:2002,ano_final:2010,evidencia_ids:["a","b"]};
  const r=projetarTextoCadastro("123",fatos,[],[app]);
  assert.match(r.campos_bling.descricao_curta,/Kia Sorento.*2002 a 2010/);
  assert.match(r.campos_bling.descricao_complementar,/Kia Sorento.*2002 a 2010/);
  assert.match(r.texto_canal_sem_html,/Kia Sorento.*2002 a 2010/);
  assert.ok(!r.campos_bling.descricao_curta.includes("<p>"));
  assert.ok(!r.pendencias.includes("aplicacao"));
  assert.throws(()=>projetarTextoCadastro("123",fatos,[],[{...app,ano_final:null} as any]));
  assert.throws(()=>projetarTextoCadastro("123",fatos,[],[{...app,ano_final:2000}]));
  assert.throws(()=>projetarTextoCadastro("123",fatos,[],[{...app,evidencia_ids:["a","a"]}]));
  assert.throws(()=>projetarTextoCadastro("123",[...fatos,{tipo:"aplicacao",texto:"Sorento 2002 em diante",evidencia_id:"ev"}]));
});
