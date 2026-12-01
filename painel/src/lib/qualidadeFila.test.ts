import {test} from "node:test";
import assert from "node:assert/strict";
import {qualidadeFila} from "./qualidadeFila.ts";
const p={sku:"X",nome:"Peça",marca:"Marca",gtin:"7894900011517",descricao_curta:"Curta",descricao_complementar:"Longa",peso_kg:1,largura_cm:1,altura_cm:1,profundidade_cm:1,situacao:"A"};
test("não conta proposta de aplicação, código ou imagem como aprovado",()=>{
 const r=qualidadeFila(p,"Motor",{oem:false,aplicacao:false,imagem:false});
 assert.equal(r.nota,70);assert.equal(r.nivel,"amarelo");
});
test("verde só quando todos os critérios observáveis estão presentes e ativo",()=>{
 const d={oem:true,aplicacao:true,imagem:true};
 assert.equal(qualidadeFila(p,"Motor",d).nivel,"verde");
 assert.equal(qualidadeFila({...p,situacao:"E"},"Motor",d).nivel,"vermelho");
});
test("HTML vazio e GTIN inválido não contam",()=>{
 const r=qualidadeFila({sku:"X",nome:"Peça",gtin:"00000000",descricao_curta:"<p>&nbsp;</p>",situacao:"A"},"Sem classificação",{oem:false,aplicacao:false,imagem:false});
 assert.equal(r.nota,10);assert.equal(r.nivel,"vermelho");
});
