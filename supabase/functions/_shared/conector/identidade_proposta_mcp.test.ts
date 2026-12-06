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

test("META P2: os três caminhos de mídia recusam escopo ausente ou diferente antes de download/storage",async()=>{
 const loja="e8260000-0000-0000-0000-000000000001",produto="e8260000-0000-0000-0000-000000000002",tarefa="e8260000-0000-0000-0000-000000000003",chave="e8260000-0000-0000-0000-000000000004";
 const entrada={sku:"FIX",produto_id:produto,bling_id:"123",tarefa_id:tarefa,tentativa:1,origem:"Fixture",pagina:"https://example.com/catalogo",url:"https://example.com/foto.png",file:{download_url:"https://example.com/foto.png",file_id:"file_fixture"},modo:"institucional",titulo:"Fixture"};
 let consultas=0,efeitos=0;
 for(const [id,escopo] of [["conecta.imagem.propor","imagem:url"],["conecta.midia.anexar_produto","midia:foto"],["conecta.banner.anexar","midia:banner"]]){
  for(const campos of [undefined,[],["codigo:oem"],["imagem:url","midia:foto","midia:banner"].filter(x=>x!==escopo)]){
   const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:{id:tarefa,produto_id:produto,mcp_sku_reservado:"FIX",mcp_bling_id_reservado:"123"},error:null})};
   const admin={from(tab:string){assert.equal(tab,"enriquecimento_tarefas");return query},async rpc(fn:string){assert.equal(fn,"mcp_reservar_tarefa_individual");consultas++;return {data:{ok:true,tarefa_id:tarefa,tentativa:1,campos_autorizados:campos,produto:{id:produto,sku:"FIX",bling_id:"123",situacao:"A"}},error:null}},storage:{getBucket(){efeitos++;throw Error("storage indevido")},from(){efeitos++;throw Error("storage indevido")}}};
   const ctx={origem:"gateway_mcp",mcpChaveId:chave,lojaId:loja,userId:chave,admin,fetch(){efeitos++;throw Error("download indevido")}} as unknown as ContextoFerramenta;
   const r=await HANDLERS[id](entrada,ctx) as {erro?:string};
   assert.match(r.erro??"",/Campo de mídia não autorizado/,id);
  }
 }
 assert.equal(consultas,12);assert.equal(efeitos,0);
});
