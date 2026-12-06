// Componentes reais; autorizações, fila e rede externa inteiramente SIMULADAS.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFile,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/'),painel=root+'painel/';
const require=createRequire(painel+'package.json'),{chromium}=require('playwright');
const fixture=painel+'.mcp-reconexao-demo.html',url='http://127.0.0.1:4183/.mcp-reconexao-demo.html';
const antigo={agente:'oauth:11111111-1111-1111-1111-111111111111',nome:'ChatGPT SIMULADO'};
const novo={agente:'oauth:22222222-2222-2222-2222-222222222222',nome:'ChatGPT SIMULADO'};
const loja='33333333-3333-3333-3333-333333333333',produto='44444444-4444-4444-4444-444444444444';
await writeFile(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">import React from 'react';import {createRoot} from 'react-dom/client';import {EnriquecerCatalogo} from '/src/componentes/EnriquecerCatalogo.tsx';import {supabase} from '/src/supabase.ts';import '/src/styles.css';supabase.rpc=async(fn,args)=>{const r=await fetch('https://mcp.local.invalid/rest/v1/rpc/'+fn,{method:'POST',body:JSON.stringify(args)});return r.ok?{data:await r.json(),error:null}:{data:null,error:'simulado'}};supabase.functions.invoke=async(fn,opts)=>{const r=await fetch('https://mcp.local.invalid/functions/v1/'+fn,{method:'POST',body:JSON.stringify(opts.body)});return {data:await r.json(),error:null}};createRoot(document.getElementById('root')).render(React.createElement(EnriquecerCatalogo,{loja:{id:'${loja}'},idsSelecionados:['${produto}']}));</script>`);
const server=spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4183'],{cwd:painel,stdio:'ignore'});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok)break}catch{}await new Promise(ok=>setTimeout(ok,100))}
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:390,height:960}});
 let agentes=[antigo],falha=false;const envios=[],erros=[];
 page.on('pageerror',e=>erros.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='127.0.0.1'&&u.pathname==='/src/config.ts')return route.fulfill({contentType:'application/javascript',body:"export const SUPABASE_URL='https://mcp.local.invalid';export const SUPABASE_CHAVE_PUBLICAVEL='publica-sintetica';"});
  if(u.hostname==='127.0.0.1')return route.continue();
  assert.equal(u.hostname,'mcp.local.invalid');
  const body=route.request().postDataJSON();
  const headers={'access-control-allow-origin':'*','content-type':'application/json'};
  if(u.pathname==='/rest/v1/rpc/mcp_agentes_enriquecimento'){
   assert.deepEqual(body,{p_loja:loja});
   return route.fulfill({status:falha?503:200,headers,body:JSON.stringify(falha?{}:agentes)});
  }
  assert.equal(u.pathname,'/functions/v1/enriquecimento-fila');
  envios.push(body);
  const alvo={produto_id:produto,tarefa_id:'55555555-5555-5555-5555-555555555555',sku:'SIM-001',nome:'Peça simulada',bling_id:'123',tipo:'mcp:cadastro'};
  const concessao={id:'66666666-6666-6666-6666-666666666666',agente:novo.agente,campos:['codigo:oem'],limite_dia:1,valido_ate:new Date(Date.now()+900000).toISOString(),revogado_em:null,tarefas:1,consumo_dia:1,dia_consumo:'2026-12-06',credencial_vigente:true};
  let resposta;
  if(body.acao==='concessao_previa'){assert.deepEqual(body,{loja_id:loja,acao:'concessao_previa',agente_mcp:novo.agente,produto_ids:[produto]});resposta={ok:true,tarefas:[alvo],ignoradas:[]};}
  else if(body.acao==='concessao_confirmar'){assert.deepEqual(body,{loja_id:loja,acao:'concessao_confirmar',agente_mcp:novo.agente,previa:[alvo],campos:['codigo:oem'],limite_dia:1,minutos:15,confirmar:true});resposta={ok:true,concessao_id:concessao.id,valido_ate:concessao.valido_ate};}
  else if(body.acao==='concessao_listar'){assert.deepEqual(body,{loja_id:loja,acao:'concessao_listar'});resposta={ok:true,concessoes:[{...concessao,revogado_em:envios.some(e=>e.acao==='concessao_revogar')?new Date().toISOString():null}]};}
  else if(body.acao==='concessao_revogar'){assert.deepEqual(body,{loja_id:loja,acao:'concessao_revogar',concessao_id:concessao.id,confirmar:true});resposta={ok:true,encerradas:1};}
  else throw Error('Ação inesperada: '+body.acao);
  return route.fulfill({headers,body:JSON.stringify(resposta)});
 });
 await page.goto(url);await page.getByRole('button',{name:'Abrir enriquecimento'}).click();
 const seletor=page.getByLabel('Agente MCP autorizado'),enviar=page.getByRole('button',{name:'Revisar concessão MCP (1 a 20 produtos)'});
 await seletor.locator('option').filter({hasText:'ChatGPT SIMULADO'}).waitFor({state:'attached'});
 await seletor.selectOption(antigo.agente);assert.equal(await enviar.isEnabled(),true);
 const reconectar=page.getByRole('link',{name:'Abrir ChatGPT para reconectar'});
 assert.equal(await reconectar.getAttribute('href'),'https://chatgpt.com/');assert.equal(await reconectar.getAttribute('target'),'_blank');
 agentes=[novo];await page.getByRole('button',{name:'Verificar autorizações'}).click();
 await page.getByRole('alert').filter({hasText:'A autorização anterior não está disponível'}).waitFor();
 assert.equal(await seletor.inputValue(),'');assert.equal(await enviar.isDisabled(),true);
 assert.equal(await page.getByRole('radio',{name:'Selecionados (1)'}).isChecked(),true);assert.equal(envios.length,0);
 await seletor.selectOption(novo.agente);agentes=[];await enviar.click();
 await page.getByRole('alert').filter({hasText:'Agente indisponível'}).waitFor();
 assert.equal(envios.length,0);assert.equal(await enviar.isDisabled(),true);
 agentes=[novo];await page.getByRole('button',{name:'Verificar autorizações'}).click();
 await seletor.locator('option').filter({hasText:'ChatGPT SIMULADO'}).waitFor({state:'attached'});
 await seletor.selectOption(novo.agente);await enviar.click();
 await page.getByRole('heading',{name:'Revise a concessão — nenhuma tarefa criada'}).waitFor();
 const confirmar=page.getByRole('button',{name:'Confirmar concessão explicitamente'});
 assert.equal(envios.length,1);assert.equal(envios[0].acao,'concessao_previa');assert.equal(await confirmar.isDisabled(),true);
 await page.getByRole('checkbox',{name:'Código OEM',exact:true}).check();
 assert.equal(await confirmar.isEnabled(),true);
 await confirmar.click();await page.getByRole('status').filter({hasText:'Concessão registrada'}).waitFor();
 await page.getByRole('heading',{name:'Concessões registradas'}).waitFor();
 await page.getByText('Consumo do agente em 06/12/2026: 1 de 1 produtos distintos · saldo de cota: 0',{exact:true}).waitFor();
 assert.deepEqual(envios.map(x=>x.acao),['concessao_previa','concessao_confirmar','concessao_listar']);
 await page.getByRole('button',{name:'Revogar concessão',exact:true}).click();assert.equal(envios.length,3);
 await page.getByRole('button',{name:'Confirmar revogação'}).click();
 await page.getByRole('status').filter({hasText:'Concessão revogada'}).waitFor();
 await page.getByText(novo.agente+' · Revogada',{exact:true}).waitFor();
 assert.deepEqual(envios.map(x=>x.acao),['concessao_previa','concessao_confirmar','concessao_listar','concessao_revogar','concessao_listar']);
 falha=true;await page.getByRole('button',{name:'Verificar autorizações'}).click();
 await page.getByRole('alert').filter({hasText:'Não foi possível consultar o Porteiro'}).waitFor();
 assert.equal(await enviar.isDisabled(),true);assert.equal(envios.length,5);
 assert.equal(await page.getByRole('radio',{name:'Selecionados (1)'}).isChecked(),true);assert.deepEqual(erros,[]);
 console.log('Reconexão assistida: sessão substituída exige seleção; pré-verificação bloqueia envio; falha de rede bloqueia; produto preservado. SIMULADO.');
}finally{if(browser)await browser.close();server.kill('SIGTERM');await rm(fixture,{force:true})}
