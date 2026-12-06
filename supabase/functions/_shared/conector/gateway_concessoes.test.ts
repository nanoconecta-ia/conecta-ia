// Transporte JSON-RPC real, policy, schema e handlers reais. Portas do banco e credenciais sintéticas.
// Não substitui teste de sessão GPT/Claude externa ou prova de gravação no PostgreSQL.
import {test} from "node:test";
import assert from "node:assert/strict";
import {tratarMcp,type PortasGateway,type ChaveMcp} from "./gateway.ts";
import {nomeParaLlm} from "./registro.ts";
import {gerarToken,sha256Hex} from "./cripto.ts";
import {aleatorioB64u} from "../pair/cripto.ts";
const L="fa664000-0000-0000-0000-000000000001",U="fa664000-0000-0000-0000-000000000002",P="fa664000-0000-0000-0000-000000000003",T="fa664000-0000-0000-0000-000000000004",K="fa664000-0000-0000-0000-000000000005",S="fa664000-0000-0000-0000-000000000006";
const base={sku:"CI-664",produto_id:P,bling_id:"66401",tarefa_id:T,tentativa:1};
const file={download_url:"https://example.com/fixture.png?signature=sintetica",file_id:"fixture_privado"};
const casos:Record<string,Record<string,unknown>>={
 "conecta.enriquecimento.propor":{...base,campo:"peso_kg",valor:"1",fonte:"Manual sintético p. 4",confianca:0.8},
 "conecta.codigo.propor":{...base,tipo:"oem",valor:"CI-OEM",fonte:"Manual sintético p. 4",confianca:0.8},
 "conecta.aplicacao.propor":{...base,marca_veiculo:"Marca sintética",modelo:"Modelo sintético",versao:"Versão sintética",motorizacao:"Motor sintético",ano_inicial:2020,ano_final:2021,tipo_ano:"comercializacao_brasil",base:"versao_do_veiculo",fonte_tipo:"manual_montadora",fonte_data:"2026-12-06",fonte_documento:"Manual sintético p. 4",codigo_conferido:"CI-OEM"},
 "conecta.imagem.propor":{...base,url:"https://example.com/fixture.png",origem:"Fixture",pagina:"https://example.com/catalogo"},
 "conecta.midia.anexar_produto":{...base,file},
 "conecta.banner.anexar":{...base,file,modo:"institucional",titulo:"Fixture"},
 "conecta.bula.propor":{...base,medidas:{largura:{valor:1,unidade:"mm"}},fonte:"Manual sintético p. 4"},
};
test("META P2: sete ferramentas pelo JSON-RPC, credencial MCP/OAuth e recusa efetiva antes de efeitos",async()=>{
 const chave=gerarToken().token,token=aleatorioB64u(),sal=aleatorioB64u(),oauth=token+"."+sal;
 const hk=await sha256Hex(chave),ht=await sha256Hex(token),hs=await sha256Hex(sal);
 let somenteLeitura=false,revogado=false,consultas=0,reservas=0,efeitos=0;
 const auditorias:Record<string,unknown>[]=[],logs:string[]=[];
 const identidade=(via:"chave"|"oauth"):ChaveMcp=>({via,chave_id:via==="oauth"?S:K,loja_id:L,criada_por:U,nome:"Fixture",escopos:somenteLeitura?["leitura"]:["leitura","propor"]});
 const portas:PortasGateway={
  validarChave:async h=>{assert.equal(h,hk);return revogado?null:identidade("chave")},
  validarOAuth:async(h,s)=>{assert.equal(h,ht);assert.equal(s,hs);return revogado?null:identidade("oauth")},
  limite:async id=>{assert.ok([K,S].includes(id));return true},
  registrar:l=>logs.push(l),
  contexto:c=>{
   const dono=(c.via==="oauth"?"oauth:":"mcp:")+c.chave_id;
   const admin={
    from(tab:string){
     assert.equal(tab,"enriquecimento_tarefas");consultas++;
     const filtros:Record<string,unknown>={};
     const q={select:()=>q,eq:(k:string,v:unknown)=>{filtros[k]=v;return q},maybeSingle:async()=>{
      assert.deepEqual(filtros,{loja_id:L,id:T,mcp_agente_autorizado:dono,lease_por:dono,status:"reivindicada",tentativas:1});
      return {data:{id:T,produto_id:P,mcp_sku_reservado:base.sku,mcp_bling_id_reservado:base.bling_id},error:null};
     }};return q;
    },
    async rpc(fn:string,args:Record<string,unknown>){
     assert.equal(fn,"mcp_reservar_tarefa_individual");reservas++;
     assert.deepEqual(args,{p_loja:L,p_dono:dono,p_tarefa:T,p_produto:P,p_sku:base.sku,p_tentativa:1,p_encerrar_bloqueado:false});
     return {data:{erro:"Concessão específica ausente, expirada ou revogada."},error:null};
    },
    storage:{getBucket(){efeitos++;throw Error("storage indevido")},from(){efeitos++;throw Error("storage indevido")}},
   };
   return {origem:"gateway_mcp",lojaId:L,userId:U,admin,dados:{},rpc:async(fn:string,args:Record<string,unknown>)=>{
    assert.equal(fn,"agente_chamada_registrar");auditorias.push(args);
    return {data:null,error:null};
   },fetch(){efeitos++;throw Error("download indevido")}} as unknown as Awaited<ReturnType<PortasGateway["contexto"]>>;
  },
 };
 async function call(tk:string,id:string,args:unknown){
  return tratarMcp({metodo:"POST",cabecalhos:{authorization:"Bearer "+tk},corpo:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:nomeParaLlm(id),arguments:args}})},portas);
 }
 for(const tk of [chave,oauth]){
  const via=tk===oauth?"oauth":"chave";
  for(const [id,args] of Object.entries(casos)){
   const r=await call(tk,id,args),m=JSON.parse(r.corpo);
   assert.equal(r.status,200,id);assert.equal(m.result.isError,true,id);
   assert.match(m.result.content[0].text,/Reserva, identidade ou autorização indisponível/,id);
   assert.equal(m.result._meta.request_id,r.cabecalhos["x-request-id"]);
   assert.equal(m.result._meta["mcp/www_authenticate"],undefined,"recusa do Porteiro não dispara OAuth");
   const a=auditorias.at(-1)!;
   assert.equal(a.p_loja,L);assert.equal(a.p_user,U);assert.equal(a.p_ferramenta,id);
   assert.equal(a.p_mcp_chave,via==="chave"?K:null);assert.equal(a.p_pair_sessao,via==="oauth"?S:null);
   assert.equal(a.p_decisao,"permitida");
   if("file" in args){assert.ok(!JSON.stringify(a).includes(file.download_url));assert.ok(!JSON.stringify(a).includes(file.file_id));}
  }
 }
 assert.equal(consultas,14);assert.equal(reservas,14);assert.equal(efeitos,0);
 somenteLeitura=true;
 for(const tk of [chave,oauth])for(const [id,args] of Object.entries(casos)){
  const m=JSON.parse((await call(tk,id,args)).corpo);
  assert.equal(m.result.isError,true);assert.match(m.result.content[0].text,/escopo_insuficiente/);
  if(tk===oauth)assert.match(JSON.stringify(m.result._meta["mcp/www_authenticate"]),/insufficient_scope/);
 }
 assert.equal(consultas,14);assert.equal(reservas,14);
 somenteLeitura=false;revogado=true;
 for(const tk of [chave,oauth])for(const [id,args] of Object.entries(casos))assert.equal((await call(tk,id,args)).status,401,id);
 assert.equal(consultas,14);assert.equal(reservas,14);assert.equal(efeitos,0);assert.equal(auditorias.length,28);
 for(const segredo of [chave,oauth,file.download_url,file.file_id])assert.ok(!logs.join("\n").includes(segredo));
});
