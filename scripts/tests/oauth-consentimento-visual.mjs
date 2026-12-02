// Componente nativo real, RPCs SIMULADAS e toda rede externa bloqueada.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFile,rm,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/'),painel=root+'painel/';
const require=createRequire(painel+'package.json'),{chromium}=require('playwright');
const fixture=painel+'.oauth-demo.html';
await writeFile(fixture,`<html lang="pt-BR"><meta name="viewport" content="width=device-width, initial-scale=1.0"><p style="text-align:center">DEMONSTRAÇÃO · CONSENTIMENTO SIMULADO</p><div id="root"></div><script type="module">import React from 'react';import {createRoot} from 'react-dom/client';import {AutorizarAgente} from '/src/paginas/AutorizarAgente.tsx';import '/src/styles.css';import {supabase} from '/src/supabase.ts';const caso=new URLSearchParams(location.search).get('caso');if(caso==='antiga'){const token='e30.'+btoa(JSON.stringify({amr:[{timestamp:Math.floor(Date.now()/1000)-1800}]}))+'.sintetico';supabase.auth.getSession=async()=>({data:{session:{access_token:token}},error:null});supabase.auth.getUser=async()=>({data:{user:{id:'usuario-sintetico',email:'teste@example.invalid'}},error:null});supabase.auth.signInWithPassword=async({password})=>({data:{user:password==='senha-sintetica'?{id:'usuario-sintetico'}:null},error:password==='senha-sintetica'?null:{message:'senha invalida'}});supabase.rpc=async(fn,args)=>{const response=await fetch('https://oauth.local.invalid/rest/v1/rpc/'+fn,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)});return {data:await response.json(),error:null};};}createRoot(document.getElementById('root')).render(React.createElement(AutorizarAgente,{codigo:'${'c'.repeat(43)}'}));</script></html>`);
const server=spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4182'],{cwd:painel,stdio:'ignore'});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:4182/.oauth-demo.html')).ok)break}catch{}await new Promise(ok=>setTimeout(ok,100))}
 browser=await chromium.launch({headless:true});const page=await browser.newPage(),erros=[],calls=[];let falha=false,mcpSemRenovacao=false,confirmarComSucesso=false,retornos=0;
 page.on('pageerror',e=>erros.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.hostname==='127.0.0.1'&&u.pathname==='/src/config.ts')return route.fulfill({contentType:'application/javascript',body:"export const SUPABASE_URL='https://oauth.local.invalid';export const SUPABASE_CHAVE_PUBLICAVEL='publica-sintetica';"});
  if(u.hostname==='127.0.0.1')return route.continue();
  if(u.hostname==='cliente.example'){assert.equal(u.pathname,'/callback');assert.equal(u.searchParams.get('state'),'state-sintetico');assert.equal(u.searchParams.get('code'),'c'.repeat(43));retornos++;return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><h1>Callback SIMULADO OK</h1>'});}
  assert.equal(u.hostname,'oauth.local.invalid');assert.equal(req.method(),'POST');
  const body=req.postDataJSON();calls.push({path:u.pathname,body});let data;
  if(u.pathname.endsWith('/oauth_pair_detalhe'))data=falha?null:{nome:'Cliente SIMULADO',redirect_uri:'https://cliente.example/callback',state:'state-sintetico',offline:!mcpSemRenovacao,recurso:mcpSemRenovacao?'conector-mcp':'conecta-gateway',escopos:mcpSemRenovacao?['mcp:leitura','mcp:propor']:['produtos:ler','bling:consultar'],duracao_min:mcpSemRenovacao?1440:60,lojas:[{id:'loja-A',nome:'Empresa A SIMULADA'}]};
  else if(u.pathname.endsWith('/oauth_pair_aprovar')){assert.equal(body.p_loja,'loja-A');assert.deepEqual(body.p_escopos,['bling:consultar']);assert.equal(body.p_duracao,15);assert.equal(body.p_offline,false);data=confirmarComSucesso?{ok:true,redirect_uri:'https://cliente.example/callback',state:'state-sintetico'}:{ok:false,motivo:'reconfirmacao_necessaria'}}
  else throw Error('Endpoint inesperado '+u.pathname);
  return route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
 });
 await mkdir(root+'evidencias-estudio',{recursive:true});
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:960});await page.goto('http://127.0.0.1:4182/.oauth-demo.html');
  await page.getByRole('heading',{name:'Cliente SIMULADO'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByLabel('Ver produtos da loja',{exact:false}).uncheck();await page.getByLabel('Permitir renovação',{exact:false}).uncheck();
  await page.screenshot({path:root+`evidencias-estudio/oauth-consentimento-${width}-SIMULADO.png`,fullPage:true});
  await page.getByRole('button',{name:'Autorizar acesso',exact:true}).click();
  const confirmar=page.getByRole('button',{name:'Confirmar identidade e autorizar',exact:true});
  await confirmar.waitFor();
  const senha=page.getByLabel('Confirme a senha da sua conta',{exact:true});
  await senha.waitFor();assert.equal(await senha.getAttribute('type'),'password');
  assert.equal(await confirmar.isDisabled(),true);
  assert.equal(await page.getByRole('button',{name:'Entrar novamente',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Autorizar acesso',exact:true}).count(),0);
  assert.equal(await page.getByLabel('Ver produtos da loja',{exact:false}).isChecked(),false);
  assert.equal(await page.getByLabel('Permitir renovação',{exact:false}).isChecked(),false);
  await senha.fill('senha-sintetica');assert.equal(await confirmar.isEnabled(),true);await senha.clear();
  assert.equal(await confirmar.isDisabled(),true);assert.match(page.url(),/127\.0\.0\.1/);
  await page.screenshot({path:root+`evidencias-estudio/oauth-reconfirmacao-${width}-SIMULADO.png`,fullPage:true});
 }
 mcpSemRenovacao=true;await page.reload();await page.getByRole('heading',{name:'Cliente SIMULADO'}).waitFor();
 const duracao=page.getByLabel('Duração da sessão');assert.deepEqual(await duracao.locator('option').evaluateAll(xs=>xs.map(x=>x.value)),['5','15']);
 assert.equal(await page.getByLabel('Permitir renovação',{exact:false}).count(),0);
 assert.equal(await page.getByRole('status').filter({hasText:'O cliente não solicitou renovação automática'}).count(),1);
 falha=true;await page.reload();await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('button',{name:'Autorizar acesso',exact:true}).count(),0);
 falha=false;mcpSemRenovacao=false;confirmarComSucesso=true;
 await page.goto('http://127.0.0.1:4182/.oauth-demo.html?caso=antiga');
 const confirmar=page.getByRole('button',{name:'Confirmar identidade e autorizar',exact:true});
 await confirmar.waitFor();assert.equal(await confirmar.isDisabled(),true);
 await page.getByLabel('Ver produtos da loja',{exact:false}).uncheck();await page.getByLabel('Permitir renovação',{exact:false}).uncheck();
 const antes=calls.filter(c=>c.path.endsWith('/oauth_pair_aprovar')).length;
 await page.getByLabel('Confirme a senha da sua conta',{exact:true}).fill('senha-sintetica');
 try{await Promise.all([page.waitForURL(u=>u.origin==='https://cliente.example'&&u.pathname==='/callback',{timeout:15000}),confirmar.click()]);await page.getByRole('heading',{name:'Callback SIMULADO OK',exact:true}).waitFor({timeout:10000});assert.equal(retornos,1);assert.equal(new URL(page.url()).searchParams.get('state'),'state-sintetico');assert.equal(new URL(page.url()).searchParams.get('code'),'c'.repeat(43));}catch(e){console.error('Retorno simulado não concluído:',{retornos,host:new URL(page.url()).hostname,alertas:await page.getByRole('alert').allTextContents(),rpc:calls.map(c=>c.path),erros});throw e;}
 assert.equal(calls.filter(c=>c.path.endsWith('/oauth_pair_aprovar')).length,antes+1);
 assert.deepEqual(erros,[]);assert.equal(antes,2);
 console.log('Consentimento nativo em 1440/390px: permissões e renovação reduzíveis, empresa exata e falha de autenticação bloqueiam autorização. SIMULADO.');
}finally{if(browser)await browser.close();server.kill('SIGTERM');await rm(fixture,{force:true})}
