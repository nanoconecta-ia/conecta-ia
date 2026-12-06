import {test} from "node:test";
import assert from "node:assert/strict";
import {HANDLERS,type ContextoFerramenta} from "./handlers.ts";
import {dadosSupabase as dadosPair} from "../pair/gateway_dados.ts";
import {executarFerramenta,type Contexto} from "../ia/ferramentas.ts";

test("META: gateway MCP sem credencial não usa caminho avulso e mídia sem reserva não baixa arquivo",async()=>{
 const c={origem:"gateway_mcp",lojaId:"e8260000-0000-0000-0000-000000000001",
  admin:{from(){throw Error("leitura indevida")},rpc(){throw Error("escrita indevida")}},
  fetch(){throw Error("download indevido")}
 } as unknown as ContextoFerramenta;
 const entradas:Record<string,Record<string,unknown>>={
  "conecta.enriquecimento.propor":{sku:"FIX",campo:"peso_kg",valor:1,fonte:"fixture"},
  "conecta.codigo.propor":{sku:"FIX",tipo:"fabricante",valor:"FIX-1",fonte:"fixture"},
  "conecta.aplicacao.propor":{sku:"FIX"},
  "conecta.imagem.propor":{sku:"FIX",url:"https://example.invalid/foto.png"},
  "conecta.midia.anexar_produto":{sku:"FIX",file:{download_url:"https://example.invalid/foto.png",file_id:"file_fixture"}},
  "conecta.banner.anexar":{sku:"FIX",file:{download_url:"https://example.invalid/foto.png",file_id:"file_fixture"}},
  "conecta.bula.propor":{sku:"FIX",fonte:"Fixture",medidas:{largura:{valor:1,unidade:"mm"}}}
 };
 for(const [id,e] of Object.entries(entradas)){
  const r=await HANDLERS[id](e,c) as {erro?:string};
  assert.match(r.erro??"",/tarefa|tentativa/,id);
 }
});

test("META: chat e ponte QR sem reserva autenticada não escrevem por SKU",async()=>{
 const admin={from(){throw Error("leitura indevida")},rpc(){throw Error("escrita indevida")}};
 const loja="e8260000-0000-0000-0000-000000000001";
 const e={sku:"FIX",campo:"peso_kg",valor:"1",fonte:"Fixture",tipo:"fabricante",url:"https://example.invalid/foto.png"};
 const chat={lojaId:loja,admin,plugins:[],credencial:async()=>null} as unknown as Contexto;
 for(const nome of ["propor_enriquecimento","propor_codigo","propor_aplicacao","propor_imagem"]){
  const r=await executarFerramenta(nome,e,chat) as {erro?:string};
  assert.ok(r.erro,nome);
 }
 const c={lojaId:loja,origem:"chat",admin} as unknown as ContextoFerramenta;
 for(const id of ["conecta.enriquecimento.propor","conecta.codigo.propor","conecta.aplicacao.propor","conecta.imagem.propor"]){
  assert.ok((await HANDLERS[id](e,c) as {erro?:string}).erro,id);
 }
 const qr=dadosPair(admin as never);
 for(const fn of [qr.proporEnriquecimento,qr.proporCodigo,qr.proporAplicacao,qr.proporImagem,qr.proporBula]){
  assert.ok((await fn(loja,e) as {erro?:string}).erro);
 }
});
