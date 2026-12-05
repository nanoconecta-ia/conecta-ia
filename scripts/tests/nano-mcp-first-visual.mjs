// Homologação visual do Assistente REAL, com flag ligada e backend inteiramente sintético.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFile,rm,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/'),painel=root+'painel/';
const require=createRequire(painel+'package.json'),{chromium}=require('playwright');
const fixture=painel+'.nano-mcp-first-demo.html',url='http://127.0.0.1:4184/.nano-mcp-first-demo.html';
const loja='33333333-3333-4333-8333-333333333333',produto='44444444-4444-4444-8444-444444444444',tarefa='55555555-5555-4555-8555-555555555555';
const a={agente:'oauth:11111111-1111-4111-8111-111111111111',nome:'ChatGPT SIMULADO'},b={agente:'oauth:22222222-2222-4222-8222-222222222222',nome:'Claude SIMULADO'},chave={agente:'mcp:77777777-7777-4777-8777-777777777777',nome:'Chave legada SIMULADA'};
await writeFile(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {Assistente} from '/src/paginas/Assistente.tsx';import {supabase} from '/src/supabase.ts';import '/src/styles.css';
if(import.meta.env.VITE_NANO_MCP_FIRST!=='1')throw Error('Flag MCP First ausente');
async function mock(path,body){const r=await fetch('https://mcp.local.invalid/'+path,{method:'POST',body:JSON.stringify(body)});return r.ok?{data:await r.json(),error:null}:{data:null,error:'simulado'};}
supabase.rpc=(fn,args)=>mock('rpc/'+fn,args);
// functions é um getter do SDK: exercitar o cliente real contra a rota interceptada.
supabase.from=table=>{const args={table,filtros:[],colunas:null};const q={select:c=>(args.colunas=c,q),eq:(k,v)=>(args.filtros.push([k,v]),q),like:(k,v)=>(args.filtros.push([k,v]),q),order:()=>q,limit:n=>(args.limite=n,q),then:(ok,err)=>mock('leitura',args).then(ok,err)};return q;};
createRoot(document.getElementById('root')).render(React.createElement(Assistente,{loja:{id:'${loja}',slug:'mobis',nome:'Loja SIMULADA',perfil_ramo:'autopecas',ambiente:'teste',modo_venda:'whatsapp'}}));
</script>`);
const server=spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4184','--strictPort'],{cwd:painel,stdio:'ignore',env:{...process.env,VITE_NANO_MCP_FIRST:'1'}});
let browser;
try{
 let pronto=false;for(let i=0;i<100;i++){try{if((await fetch(url)).ok){pronto=true;break}}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(pronto,'Vite não iniciou');
 browser=await chromium.launch({headless:true});await mkdir(root+'evidencias-estudio',{recursive:true});
 for(const largura of [1280,390]){
  const context=await browser.newContext({viewport:{width:largura,height:900},serviceWorkers:'block'});const page=await context.newPage();
  let agentes=[a,b,chave],falha=false,duplicado=false;const envios=[],erros=[],rede=[];
  page.on('pageerror',e=>erros.push(e.message));
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='127.0.0.1'&&u.pathname==='/src/config.ts')return route.fulfill({contentType:'application/javascript',body:"export const SUPABASE_URL='https://mcp.local.invalid';export const SUPABASE_CHAVE_PUBLICAVEL='publica-sintetica';"});
   if(u.origin===new URL(url).origin)return route.continue();
   if(u.hostname!=='mcp.local.invalid'){rede.push(u.hostname);return route.abort();}
   const req=route.request(),headers={'access-control-allow-origin':'*','content-type':'application/json'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{...headers,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':req.headers()['access-control-request-headers']??'content-type, authorization, apikey, x-client-info'}});
   const body=req.postDataJSON();let resposta;
   if(u.pathname==='/rpc/mcp_agentes_enriquecimento'){assert.deepEqual(body,{p_loja:loja});return route.fulfill({status:falha?503:200,headers,body:JSON.stringify(falha?{}:agentes)});}
   if(u.pathname==='/functions/v1/enriquecimento-fila'){assert.deepEqual(body,{loja_id:loja,acao:'enfileirar_mcp',escopo:'selecionados',produto_ids:[produto],confirmar:true,agente_mcp:b.agente,limite:1});envios.push(body);resposta={ok:true,tarefas:[{produto_id:produto,tarefa_id:tarefa}],ignoradas:[]};}
   else if(u.pathname==='/leitura'){
    assert.ok(body.filtros.some(([k,v])=>k==='loja_id'&&v===loja));
    if(body.table==='produtos'){const p={id:produto,sku:'SIM-82892/',nome:'Produto SIMULADO',situacao:'A'};assert.ok(body.filtros.some(([k,v])=>k==='situacao'&&v==='A'));assert.equal(body.limite,2);resposta=duplicado?[p,p]:[p];}
    else if(body.table==='enriquecimento_tarefas'){assert.ok(body.filtros.some(([k,v])=>k==='produto_id'&&v===produto));resposta=envios.length?[{id:tarefa,status:'reivindicada',criado_em:'2026-12-05T10:00:00Z',tentativas:2,lease_ate:null,mcp_agente_autorizado:b.agente}]:[];}
    else if(['produto_enriquecimento','produto_codigos','produto_aplicacoes'].includes(body.table)){
     assert.ok(body.filtros.some(([k,v])=>k==='produto_id'&&v===produto));
     resposta=body.table==='produto_enriquecimento'?[
      {id:'p1',mcp_tarefa_id:tarefa,mcp_tentativa:1,mcp_agente:b.agente,status:'a_confirmar'},
      {id:'p2',mcp_tarefa_id:tarefa,mcp_tentativa:2,mcp_agente:b.agente,status:'a_confirmar'},
      {id:'p3',mcp_tarefa_id:tarefa,mcp_tentativa:2,mcp_agente:a.agente,status:'a_confirmar'},
      {id:'p4',mcp_tarefa_id:'outra-tarefa',mcp_tentativa:2,mcp_agente:b.agente,status:'a_confirmar'}
     ]:[];
    }
    else if(body.table==='agente_atividades'){assert.ok(body.filtros.some(([k,v])=>k==='produto_id'&&v===produto));resposta=[{id:'atividade-sintetica',tipo:'resumo',ferramenta:'nano.atividade.registrar',resumo:'Resumo SIMULADO; não comprova conclusão.',criado_em:'2026-12-05T10:00:00Z'}];}
    else throw Error('Tabela inesperada '+body.table);
   }else throw Error('Chamada inesperada '+u.pathname);
   return route.fulfill({headers,body:JSON.stringify(resposta)});
  });
  await page.goto(url);const area=page.getByRole('region',{name:'Nano.IA MCP First'});await area.waitFor();
  assert.equal(await page.getByRole('button',{name:'Agente MCP · prioritário'}).getAttribute('aria-pressed'),'true');
  const sku=area.getByLabel('SKU exato do Bling');await sku.fill('SIM-82892/');
  duplicado=true;await area.getByRole('button',{name:'Conferir produto'}).click();await area.getByRole('alert').filter({hasText:'Identidade não localizada ou ambígua'}).waitFor();assert.equal(envios.length,0);
  duplicado=false;await area.getByRole('button',{name:'Conferir produto'}).click();
  const seletor=area.getByLabel('Agente MCP autorizado'),confirmar=area.getByRole('checkbox',{name:'Autorizo a pesquisa deste produto pelo agente selecionado.'}),enviar=area.getByRole('button',{name:'Registrar solicitação MCP'});
  await seletor.locator('option').filter({hasText:'Claude SIMULADO'}).waitFor({state:'attached'});
  await seletor.selectOption(chave.agente);assert.equal(await confirmar.isDisabled(),true);assert.equal(await enviar.isDisabled(),true);
  await seletor.selectOption(a.agente);await confirmar.check();assert.equal(await enviar.isEnabled(),true);
  await seletor.selectOption(b.agente);assert.equal(await confirmar.isChecked(),false);assert.equal(await enviar.isDisabled(),true);
  await confirmar.check();agentes=[a];await enviar.click();
  await area.getByRole('alert').filter({hasText:'Autorização indisponível'}).waitFor();assert.equal(envios.length,0);
  agentes=[a,b];await area.getByRole('button',{name:'Verificar autorizações'}).click();await seletor.locator('option').filter({hasText:'Claude SIMULADO'}).waitFor({state:'attached'});
  await seletor.selectOption(b.agente);await confirmar.check();falha=true;await enviar.click();
  await area.getByRole('alert').filter({hasText:'Autorização indisponível'}).waitFor();assert.equal(envios.length,0);
  falha=false;await area.getByRole('button',{name:'Verificar autorizações'}).click();await seletor.locator('option').filter({hasText:'Claude SIMULADO'}).waitFor({state:'attached'});
  await seletor.selectOption(b.agente);await confirmar.check();await enviar.click();
  await area.getByText('Solicitação confirmada:',{exact:false}).waitFor();await area.getByRole('region',{name:'Histórico MCP do produto'}).waitFor();
  assert.equal(envios.length,1);assert.equal(await enviar.isDisabled(),true);
  assert.ok(await area.getByText(tarefa,{exact:true}).count()>=1);
  assert.equal(await area.getByText('Resumo SIMULADO; não comprova conclusão.',{exact:false}).count(),1);
  assert.equal(await area.getByText('Tentativa 1 · 1 proposta vinculada(s)',{exact:true}).count(),1);
  assert.equal(await area.getByText('Tentativa 2 · 1 proposta vinculada(s)',{exact:true}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'overflow horizontal');
  assert.deepEqual(erros,[]);assert.deepEqual(rede,[]);
  await page.screenshot({path:root+'evidencias-estudio/nano-mcp-first-'+largura+'-SIMULADO.png',fullPage:true});
  await context.close();console.log('Nano MCP First flag=1 '+largura+'px: identidade, OAuth, troca, revogação, falha fechada, fila e histórico OK — SIMULADO');
 }
}finally{await browser?.close();server.kill('SIGTERM');await rm(fixture,{force:true});}
