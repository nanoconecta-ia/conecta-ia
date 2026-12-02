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
const loja='33333333-3333-3333-3333-333333333333',produto='44444444-4444-4444-4444-444444444444',tarefa='55555555-5555-5555-5555-555555555555',concessao='66666666-6666-6666-6666-666666666666';
await writeFile(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">import React from 'react';import {createRoot} from 'react-dom/client';import {EnriquecerCatalogo} from '/src/componentes/EnriquecerCatalogo.tsx';import {supabase} from '/src/supabase.ts';import '/src/styles.css';supabase.rpc=async(fn,args)=>{const r=await fetch('https://mcp.local.invalid/rest/v1/rpc/'+fn,{method:'POST',body:JSON.stringify(args)});return r.ok?{data:await r.json(),error:null}:{data:null,error:'simulado'}};supabase.functions.invoke=async(fn,opts)=>{const r=await fetch('https://mcp.local.invalid/functions/v1/'+fn,{method:'POST',body:JSON.stringify(opts.body)});return {data:await r.json(),error:null}};createRoot(document.getElementById('root')).render(React.createElement(EnriquecerCatalogo,{loja:{id:'${loja}'},idsSelecionados:['${produto}']}));</script>`);
const server=spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4183'],{cwd:painel,stdio:'ignore'});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok)break}catch{}await new Promise(ok=>setTimeout(ok,100))}
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:390,height:960}});
 let agentes=[antigo],falha=false,revogada=false;const envios=[],erros=[];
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
  assert.equal(u.pathname,'/functions/v1/mcp-concessoes');
  envios.push(body);
  const alvo={produto_id:produto,tarefa_id:tarefa,sku:'CI-001',nome:'Peça sintética',bling_id:'100',tipo:'mcp:cadastro',aviso_historico_bling:'Há histórico excluído; somente o ativo será pesquisado.'};
  let resposta;
  if(body.acao==='previa'){
   assert.deepEqual(body.produto_ids,[produto]);
   resposta=agentes.some(a=>a.agente===body.agente)?{ok:true,tarefas:[alvo],ignoradas:[],gravou:false}:{erro:'Agente indisponível'};
  }else if(body.acao==='confirmar'){
   assert.equal(body.agente,novo.agente);assert.deepEqual(body.tarefas,[alvo]);assert.deepEqual(body.campos,['campo:peso_kg']);assert.equal(body.confirmar,true);
   resposta={ok:true,concessao_id:concessao};
  }else if(body.acao==='revogar'){
   assert.equal(body.concessao_id,concessao);assert.equal(body.confirmar,true);revogada=true;resposta={ok:true,encerradas:1};
  }else if(body.acao==='listar'){
   resposta={ok:true,concessoes:[{id:concessao,agente:novo.agente,escopo:'produto',campos:['campo:peso_kg'],limite_dia:5,valido_ate:new Date(Date.now()+600000).toISOString(),revogado_em:revogada?new Date().toISOString():null,tarefas:1}]};
  }else throw Error('Ação inesperada');
  return route.fulfill({headers,body:JSON.stringify(resposta)});
 });
 await page.goto(url);await page.getByRole('button',{name:'Abrir enriquecimento'}).click();
 const seletor=page.getByLabel('Agente MCP autorizado'),enviar=page.getByRole('button',{name:'Conferir lista exata antes de autorizar'});
 await seletor.locator('option').filter({hasText:'ChatGPT SIMULADO'}).waitFor({state:'attached'});
 await page.getByLabel('Peso',{exact:true}).check();
 await seletor.selectOption(antigo.agente);assert.equal(await enviar.isEnabled(),true);
 const reconectar=page.getByRole('link',{name:'Abrir ChatGPT para reconectar'});
 assert.equal(await reconectar.getAttribute('href'),'https://chatgpt.com/');assert.equal(await reconectar.getAttribute('target'),'_blank');
 agentes=[novo];await page.getByRole('button',{name:'Verificar autorizações'}).click();
 await page.getByRole('alert').filter({hasText:'A autorização anterior não está disponível'}).waitFor();
 assert.equal(await seletor.inputValue(),'');assert.equal(await enviar.isDisabled(),true);
 assert.equal(await page.getByRole('radio',{name:'Selecionados (1)'}).isChecked(),true);assert.equal(envios.length,0);
 await seletor.selectOption(novo.agente);agentes=[];await enviar.click();
 await page.getByRole('status').filter({hasText:'Operação não confirmada'}).waitFor();
 assert.equal(envios.filter(x=>x.acao==='confirmar').length,0);
 agentes=[novo];await page.getByRole('button',{name:'Verificar autorizações'}).click();
 await seletor.locator('option').filter({hasText:'ChatGPT SIMULADO'}).waitFor({state:'attached'});
 await seletor.selectOption(novo.agente);await enviar.click();
 await page.getByRole('region',{name:'Prévia de autorização MCP'}).waitFor();
 await page.getByRole('alert').filter({hasText:'histórico excluído'}).waitFor();
 assert.equal(envios.filter(x=>x.acao==='confirmar').length,0);
 await page.getByRole('button',{name:'Autorizar exatamente 1 tarefa(s) · 15 min'}).click();
 await page.getByRole('status').filter({hasText:'Concessão registrada'}).waitFor();
 assert.equal(envios.filter(x=>x.acao==='confirmar').length,1);
 page.on('dialog',dialog=>void dialog.accept());
 await page.getByRole('button',{name:'Revogar concessão'}).click();
 await page.getByRole('status').filter({hasText:'Revogação confirmada'}).waitFor();
 assert.equal(envios.filter(x=>x.acao==='revogar').length,1);
 falha=true;await page.getByRole('button',{name:'Verificar autorizações'}).click();
 await page.getByRole('alert').filter({hasText:'Não foi possível consultar o Porteiro'}).waitFor();
 assert.equal(await enviar.isDisabled(),true);assert.equal(envios.filter(x=>x.acao==='confirmar').length,1);
 assert.equal(await page.getByRole('radio',{name:'Selecionados (1)'}).isChecked(),true);assert.deepEqual(erros,[]);
 console.log('Reconexão assistida: sessão substituída, prévia sem escrita, alerta histórico, confirmação e revogação explícitas, falha de rede e produto preservado. SIMULADO.');
}finally{if(browser)await browser.close();server.kill('SIGTERM');await rm(fixture,{force:true})}
