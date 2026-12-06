import {test} from "node:test";
import assert from "node:assert/strict";
import {projetarFontesVisuais,contextoVisualMontadora,type FonteVisualPublicavel} from "./identidadeVisualSaas.ts";
const id=(n:number)=>"fa666000-0000-0000-0000-"+String(n).padStart(12,"0");
const fonte:FonteVisualPublicavel={lojaId:id(1),ativoId:id(2),versaoLayout:id(3),sha256:"a".repeat(64),papel:"titulo",peso:700,estilo:"normal",estado:"validado",licencaWeb:true,bytesValidados:true};
test("META visual: projeção de fonte com loja, revisão, licença web e bytes validados",()=>{
 const privado={...fonte,storagePath:"privado",licencaDocumento:"interno",usuario:"privado"};
 assert.deepEqual(projetarFontesVisuais(id(1),id(3),[privado]),[{ativoId:id(2),sha256:"a".repeat(64),papel:"titulo",peso:700,estilo:"normal"}]);
 for(const a of [{...fonte,lojaId:id(4)},{...fonte,versaoLayout:id(4)},{...fonte,estado:"revogado" as const},{...fonte,estado:"rascunho" as const},{...fonte,licencaWeb:false},{...fonte,bytesValidados:false},{...fonte,sha256:"inválido"},{...fonte,peso:999}]){
  assert.deepEqual(projetarFontesVisuais(id(1),id(3),[a]),[]);
 }
 assert.deepEqual(projetarFontesVisuais(id(1),null,[fonte]),[]);
 assert.deepEqual(projetarFontesVisuais(id(1),id(3),[fonte,{...fonte,ativoId:id(5)}]),[]);
});
test("META visual: contexto homologado não troca fabricante ou produto",()=>{
 const p={lojaId:id(1),produtoId:id(2),fabricante:"MAHLE",montadoraId:id(3)};
 const perfil={lojaId:id(1),produtoId:id(2),montadoraId:id(3),aplicacaoAprovada:true,perfilPublicado:true,cor:"#002c5f"};
 assert.deepEqual(contextoVisualMontadora(p,[perfil]),{fabricante:"MAHLE",produtoId:id(2),contexto:{montadoraId:id(3),cor:"#002c5f"}});
 for(const x of [{...perfil,lojaId:id(4)},{...perfil,produtoId:id(4)},{...perfil,montadoraId:id(4)},{...perfil,aplicacaoAprovada:false},{...perfil,perfilPublicado:false},{...perfil,cor:"url(javascript:alert(1))"}]){
  assert.deepEqual(contextoVisualMontadora(p,[x]),{fabricante:"MAHLE",produtoId:id(2),contexto:null});
 }
 assert.equal(contextoVisualMontadora(p,[perfil,perfil]).contexto,null);
});
