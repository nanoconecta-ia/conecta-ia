import assert from "node:assert/strict";
import {test} from "node:test";
import {perfisPublicos,contraste} from "./meta_perfil_visual.ts";
const base={tipo:"marca",nome:"Fixture R05",accent:"#164d80",deep:"#112e4e",soft:"#eaf1f8"};
test("projeção pública de paleta devolve somente campos permitidos",()=>{
 assert.deepEqual(perfisPublicos([{...base,loja_id:"privado",logotipo_url:"privado",aprovado_por:"privado",tokens_css:"privado"}]),[base]);
});
test("paleta rejeita baixo contraste, tokens arbitrários e escopo desconhecido",()=>{
 assert.deepEqual(perfisPublicos([{...base,deep:"#fffFFF"},{...base,accent:"var(--x)"},{...base,soft:"#000000"},{...base,tipo:"loja"}]),[]);
 assert.ok(contraste("#ffffff","#164d80")>=4.5);
});
