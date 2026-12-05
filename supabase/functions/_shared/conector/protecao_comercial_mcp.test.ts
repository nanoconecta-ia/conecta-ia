import {test} from "node:test";
import assert from "node:assert/strict";
import {FERRAMENTAS_CONECTOR,ferramentasVisiveis,nomeParaLlm} from "./registro.ts";
import {MCP_TECNICAS,MCP_RESTRITAS,ferramentaTecnicaMcp,entradaComercialMcp,saidaTecnicaMcp} from "./protecao_comercial_mcp.ts";
import {tratarMcp,type PortasGateway} from "./gateway.ts";
import {gerarToken,sha256Hex} from "./cripto.ts";
import {despachar} from "./despacho.ts";

test("S18: todas as ferramentas MCP ativas têm classificação explícita; novas ferramentas não são liberadas automaticamente",()=>{
 for(const f of FERRAMENTAS_CONECTOR.filter(f=>f.estado==="ativa"&&f.exposicao.mcp&&f.permissao!=="executar"))
  assert.notEqual(MCP_TECNICAS.has(f.id),MCP_RESTRITAS.has(f.id),f.id);
 assert.equal(ferramentaTecnicaMcp("nova.ferramenta.comercial"),false);
 assert.ok(ferramentasVisiveis("chat").some(f=>f.id==="bling.produtos.preparar_alteracao_preco"),"chat administrativo inalterado");
});
test("S18: campos comerciais aninhados, aliases, linhas campo/valor e textos monetários não atravessam a fronteira",()=>{
 const original={sku:"SIM-1",fabricante:"Fábrica SIMULADA",preco:71,estoque:72,nested:[{custo_unitario:73,fornecedor_id:"SIM-FORN",price:74,stockQuantity:75,saldoVirtualTotal:76,peso_kg:2},{campo:"espec:preco_venda",valor:77},{campo:"peso_kg",valor:3}],aviso:"Preço R$ 78,90",descricao:"Peça técnica"};
 const out=saidaTecnicaMcp("engenharia.bula.verificar",original,true) as any;
 assert.deepEqual(out,{sku:"SIM-1",fabricante:"Fábrica SIMULADA",nested:[{peso_kg:2},{campo:"peso_kg",valor:3}],aviso:"[informação comercial protegida]",descricao:"Peça técnica"});
 assert.equal(original.preco,71,"não muta dados administrativos");
 for(const e of [{campo:"espec:custo_unitario",valor:"79"},{itens:[{operacao:"bling.produtos.alterar_preco"}]},{campos:["preco_venda"]},{depois:{supplierId:"FORN"}},{resumo:"R$ 99,00"},{valor:"saldoVirtualTotal"}])assert.equal(entradaComercialMcp(e),true,JSON.stringify(e));
 assert.equal(entradaComercialMcp({sku:"SIM-1",campo:"espec:diametro_mm",valor:"24",fonte:"manual do fabricante"}),false);
});
test("S18: projeções positivas descartam chaves desconhecidas e propostas antigas sem expor títulos/itens",()=>{
 assert.deepEqual(saidaTecnicaMcp("conecta.catalogo.listar",[{sku:"SIM",nome:"Peça",preco:9,estoque:5,dado_desconhecido:123}],true),[{sku:"SIM",nome:"Peça"}]);
 assert.deepEqual(saidaTecnicaMcp("conecta.catalogo.ver",{sku:"SIM",peso_kg:2,preco:9,estoque:5,faltando_para_publicar:["preço"]},true),{sku:"SIM",peso_kg:2});
 assert.deepEqual(saidaTecnicaMcp("conecta.proposta.estado",{id:"p",estado:"pendente",versao:1,titulo:"Ajuste 400",itens:[{motivo:"500"}]},true),{id:"p",versao:1,estado:"pendente"});
 assert.deepEqual(saidaTecnicaMcp("bling.produtos.consultar",{fonte:"Bling",produto:{codigo:"SIM",nome:"Peça",preco:99,estoque:{saldoVirtualTotal:7},fornecedores:["F"],dimensoes:{largura:3,extra:7}}},true),{fonte:"Bling",produto:{codigo:"SIM",nome:"Peça",dimensoes:{largura:3}}});
});
test("S18: descoberta e chamadas diretas são restritas em OAuth e chave MCP, sem consultar contexto para operação negada",async()=>{
 const {token}=gerarToken(),oauth="a".repeat(43)+"."+"b".repeat(43),loja="aaaaaaaa-0000-0000-0000-000000000001",user="bbbbbbbb-0000-0000-0000-000000000001";
 let contextos=0;
 const cred={chave_id:"cccccccc-0000-0000-0000-000000000001",loja_id:loja,criada_por:user,nome:"CI",escopos:["leitura","propor"] as ("leitura"|"propor")[]};
 const p:PortasGateway={
  validarChave:async h=>h===await sha256Hex(token)?cred:null,
  validarOAuth:async()=>({...cred,via:"oauth"}),
  limite:async()=>true,
  contexto:()=>{contextos++;throw Error("não deve montar contexto")}
 };
 const req=async(t:string,method:string,params:unknown={})=>JSON.parse((await tratarMcp({metodo:"POST",cabecalhos:{authorization:"Bearer "+t},corpo:JSON.stringify({jsonrpc:"2.0",id:1,method,params})},p)).corpo).result;
 for(const t of [token,oauth]){
  const lista=await req(t,"tools/list");
  assert.ok(lista.tools.some((x:any)=>x.name==="conecta__enriquecimento__reivindicar"));
  for(const f of FERRAMENTAS_CONECTOR.filter(f=>f.estado==="ativa"&&f.exposicao.mcp&&f.permissao!=="executar"&&!ferramentaTecnicaMcp(f.id))){
   assert.ok(!lista.tools.some((x:any)=>x.name===nomeParaLlm(f.id)),f.id);
   const r=await req(t,"tools/call",{name:nomeParaLlm(f.id),arguments:{}});
   assert.equal(r.isError,true);assert.match(r.content[0].text,/restricao_comercial_mcp/);
  }
  const r=await req(t,"tools/call",{name:"conecta__enriquecimento__propor",arguments:{sku:"SIM",campo:"espec:preco",valor:"1",fonte:"documento"}});
  assert.equal(r.isError,true);
  assert.match(r.content[0].text,/restricao_comercial_mcp/);
 }
 assert.equal(contextos,0);
});
test("S18: resposta real do gateway é técnica; despacho administrativo continua com dados comerciais",async()=>{
 const {token}=gerarToken(),cred={chave_id:"chave",loja_id:"loja",criada_por:"usuario",nome:"CI",escopos:["leitura"] as ["leitura"]};
 const produto={sku:"SIM",nome:"Peça",preco:123.45,estoque:7,fornecedor:"SIM-FORN",peso_kg:2};
 const ctx={origem:"chat" as const,lojaId:"loja",userId:"usuario",dados:{verProduto:async()=>produto} as any,rpc:async()=>({data:null,error:null}),admin:{} as any};
 const p:PortasGateway={validarChave:async()=>cred,limite:async()=>true,contexto:()=>ctx};
 const r=await tratarMcp({metodo:"POST",cabecalhos:{authorization:"Bearer "+token},corpo:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"conecta__catalogo__ver",arguments:{sku:"SIM"}}})},p);
 assert.equal(r.status,200);const externo=JSON.parse(JSON.parse(r.corpo).result.content[0].text);
 assert.deepEqual(externo,{nome:"Peça",sku:"SIM",peso_kg:2});
 const interno=await despachar("conecta.catalogo.ver",{sku:"SIM"},ctx);
 assert.equal(interno.ok,true);assert.deepEqual(interno.resultado,produto);
});
