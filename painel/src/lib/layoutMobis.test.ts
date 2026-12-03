import {test} from "node:test";
import assert from "node:assert/strict";
import {BLOCOS_COMERCIAIS,NOMES_BLOCOS,MODELOS_VISUAIS_MOBIS,modeloVisualDaOrdem,ordemPublica,intervaloPublico,moverBloco} from "./layoutMobis.ts";
test("cinco blocos comerciais e cabeçalho/rodapé protegidos fora da ordem editável",()=>{
  assert.equal(BLOCOS_COMERCIAIS.length,5);
  assert.ok(!BLOCOS_COMERCIAIS.includes("cabecalho" as never));
  assert.ok(!BLOCOS_COMERCIAIS.includes("privacidade" as never));
  assert.equal(Object.keys(NOMES_BLOCOS).length,5);
});
test("instruções inesperadas, repetidas ou incompletas são recusadas sem renderizar código",()=>{
  for(const v of [null,[],["banner","banner","taxonomia","catalogo","empresa"],
    ["banner","montadoras","taxonomia","catalogo","<script>"],["banner","montadoras","taxonomia","catalogo"]])
    assert.deepEqual(ordemPublica(v),[...BLOCOS_COMERCIAIS]);
});
test("arrastar respeita ordem e limites; intervalo de giro fica entre 4 e 15s",()=>{
  const m=moverBloco([...BLOCOS_COMERCIAIS],3,1);
  assert.deepEqual(m,["banner","catalogo","montadoras","taxonomia","empresa"]);
  assert.deepEqual(ordemPublica(m),m);
  assert.equal(intervaloPublico(4),4);
  assert.equal(intervaloPublico(15),15);
  assert.equal(intervaloPublico(0),6);
  assert.equal(intervaloPublico(60),6);
});

test("quatro modelos reais, um SKU físico e nenhum bloco artificial",()=>{
  assert.equal(MODELOS_VISUAIS_MOBIS.length,4);
  assert.deepEqual(MODELOS_VISUAIS_MOBIS.map(m=>m.id),["oficial","tecnico","impacto","hmi"]);
  for(const m of MODELOS_VISUAIS_MOBIS){
    assert.deepEqual([...m.blocos].sort(),[...BLOCOS_COMERCIAIS].sort());
    assert.equal(modeloVisualDaOrdem([...m.blocos]),m.id);
  }
});
test("sem publicação do lojista a vitrine utiliza Técnico; entradas inesperadas não ativam um estilo arbitrário",()=>{
  assert.equal(modeloVisualDaOrdem(null),"tecnico");
  assert.equal(modeloVisualDaOrdem(["banner","<script>","taxonomia","catalogo","empresa"]),"tecnico");
  assert.equal(modeloVisualDaOrdem(["catalogo","banner","montadoras","taxonomia","empresa"]),"tecnico");
});

test("showroom padrao, outros arranjos e tipografias na whitelist",async()=>{
  const {showroomDaOrdem,ordemExibicaoMobis,tipografiaPublica,MODELOS_VISUAIS_MOBIS}=await import("./layoutMobis.ts");
  assert.equal(showroomDaOrdem(undefined),true);
  assert.deepEqual(ordemExibicaoMobis(undefined),["banner","taxonomia","montadoras","catalogo","empresa"]);
  assert.equal(showroomDaOrdem(MODELOS_VISUAIS_MOBIS[0].blocos),false);
  assert.equal(tipografiaPublica("moderna"),"moderna");
  assert.equal(tipografiaPublica("classica"),"classica");
  assert.equal(tipografiaPublica("url(invalida)"),"ma-display");
});