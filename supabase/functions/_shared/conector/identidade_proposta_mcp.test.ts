import {test} from "node:test";
import assert from "node:assert/strict";
import {HANDLERS,type ContextoFerramenta} from "./handlers.ts";

test("META: gateway MCP sem credencial não usa caminho avulso e mídia sem atribuição não baixa arquivo",async()=>{
 const c={origem:"gateway_mcp",lojaId:"e8260000-0000-0000-0000-000000000001",
  admin:{from(){throw Error("leitura indevida")},rpc(){throw Error("escrita indevida")}},
  fetch(){throw Error("download indevido")}
 } as unknown as ContextoFerramenta;
 const entradas:Record<string,Record<string,unknown>>={
  "conecta.enriquecimento.propor":{sku:"FIX",campo:"peso_kg",valor:1,fonte:"fixture"},
  "conecta.codigo.propor":{sku:"FIX",tipo:"fabricante",valor:"FIX-1",fonte:"fixture"},
  "conecta.aplicacao.propor":{sku:"FIX"},
  "conecta.imagem.propor":{sku:"FIX",url:"https://example.invalid/foto.png"},
  "conecta.midia.anexar_produto":{sku:"FIX",file:{}},
  "conecta.banner.anexar":{sku:"FIX",file:{}}
 };
 for(const [id,e] of Object.entries(entradas)){
  const r=await HANDLERS[id](e,c) as {erro?:string};
  assert.match(r.erro??"",/tarefa|tentativa/,id);
 }
});
