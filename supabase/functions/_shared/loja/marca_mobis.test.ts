import { test } from "node:test";
import assert from "node:assert/strict";
import { facetasMarcaMobis, marcaPublicaMobis, marcasBrutasDaSelecao, TRIM_GO_MOBIS } from "./marca_mobis.ts";
test("Trim-Go: uma faceta e filtro de todas as grafias explícitas",()=>{
 const brutas=["Trim Go","TRIM GO","TRIMIGO AUTOPARTS","TRIMIGO","Trimigo","TRIM-GO","TRIMGO","TRIMGO AUTOPARTS","MARCA: TRIM GO","TRIM GO AUTOPARTS","Trim-Go Autoparts","INA","Frontier Genuine Parts","TRIMIGO OUTRA"];
 assert.deepEqual(facetasMarcaMobis(brutas).filter(m=>m===TRIM_GO_MOBIS),[TRIM_GO_MOBIS]);
 assert.deepEqual(marcasBrutasDaSelecao(brutas,TRIM_GO_MOBIS),brutas.slice(0,11));
 assert.deepEqual(marcasBrutasDaSelecao(brutas,"TRIM GO"),brutas.slice(0,11));
 assert.deepEqual(marcasBrutasDaSelecao(brutas,"INA"),["INA"]);
 assert.deepEqual(marcasBrutasDaSelecao(brutas,"inexistente"),[]);
 assert.deepEqual(marcasBrutasDaSelecao(["INA"],TRIM_GO_MOBIS),[]);
 assert.equal(marcaPublicaMobis(null),null);
 assert.equal(marcaPublicaMobis("TRIMIGO OUTRA"),"TRIMIGO OUTRA");
});
test("fixture de vitrine com cinco produtos Trim-Go e dois sem marca",()=>{
 const marcas=["Trim Go","TRIM GO","TRIM GO","TRIMIGO AUTOPARTS","TRIMIGO AUTOPARTS",null,null];
 const brutas=[...new Set(marcas.filter((m):m is string=>m!==null))];
 assert.deepEqual(facetasMarcaMobis(brutas),[TRIM_GO_MOBIS]);
 assert.equal(marcas.filter(m=>m!==null&&marcasBrutasDaSelecao(brutas,TRIM_GO_MOBIS).includes(m)).length,5);
 assert.equal(marcas.map(marcaPublicaMobis).filter(m=>m===null).length,2);
});
