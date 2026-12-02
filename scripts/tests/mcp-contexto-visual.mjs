// Interface real; rede, loja e registros totalmente SIMULADOS.
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import {writeFile,rm} from 'node:fs/promises';import {spawn} from 'node:child_process';import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/'),painel=root+'painel/';
const {chromium}=createRequire(painel+'package.json')('playwright');
const fixture=painel+'.mcp-contexto-demo.html',url='http://127.0.0.1:4184/.mcp-contexto-demo.html';
const usuario='11111111-1111-1111-1111-111111111111',loja='22222222-2222-2222-2222-222222222222',produto='33333333-3333-3333-3333-333333333333',tarefa='44444444-4444-4444-4444-444444444444',nova='55555555-5555-5555-5555-555555555555',outro='66666666-6666-6666-6666-666666666666',agente='oauth:77777777-7777-7777-7777-777777777777';
await writeFile(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {Fila} from '/src/paginas/Fila.tsx';import {Catalogo} from '/src/paginas/Catalogo.tsx';import {supabase} from '/src/supabase.ts';import '/src/styles.css';
const q=new URLSearchParams(location.search);const p={id:'${produto}',sku:'SIM-001',nome:'Peça SIMULADA',situacao:q.has('inativo')?'E':'A',publicado:false,taxonomia_no_id:null,categoria_bling_id:null,preco:null,estoque:null};const t={id:q.has('nova')?'${nova}':'${tarefa}',produto_id:p.id,status:'na_fila',tentativas:0,criado_em:'2026-12-02',lease_ate:null};
window.chamadas=[];window.consultas=[];
supabase.from=(tab)=>{const query={select:()=>query,eq:()=>query,like:()=>query,order:()=>query,range:()=>query,limit:()=>query,is:()=>query,or:()=>query,in:(k,ids)=>{window.consultas.push({tab,k,ids});return query},then:(ok,err)=>Promise.resolve({data:tab==='produtos'?[p]:tab==='enriquecimento_tarefas'?[t]:[],count:tab==='produtos'?1:0,error:null}).then(ok,err)};return query};
supabase.rpc=async(fn,args)=>{window.chamadas.push({fn,args});return {data:fn==='pode_administrar_loja'?true:fn==='mcp_agentes_enriquecimento'?[{agente:'${agente}',nome:'ChatGPT SIMULADO'}]:null,error:null}};
supabase.functions.invoke=async(fn,args)=>{window.chamadas.push({fn,args});return {data:{ok:true,tarefas:[],ignoradas:[]},error:null}};
const props={loja:{id:'${loja}',nome:'Loja SIMULADA',perfil_ramo:'autopecas'},usuarioId:q.has('outro')?'${outro}':'${usuario}'};
createRoot(document.getElementById('root')).render(React.createElement(q.has('catalogo')?Catalogo:Fila,props));
</script>`);
const server=spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4184'],{cwd:painel,stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok)break}catch{}await new Promise(ok=>setTimeout(ok,100))}
 browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000}});const erros=[];
 await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.hostname==='127.0.0.1'&&u.pathname==='/src/config.ts')return route.fulfill({contentType:'application/javascript',body:"export const SUPABASE_URL='https://mcp.local.invalid';export const SUPABASE_CHAVE_PUBLICAVEL='publica-sintetica';"});if(u.hostname==='127.0.0.1')return route.continue();return route.abort();});
 let page=await context.newPage();page.on('pageerror',e=>erros.push(e.message));await page.goto(url);
 let check=page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true});await check.check();await page.getByRole('button',{name:'Salvar contexto atual'}).click();
 await page.getByLabel('Agente MCP autorizado').first().selectOption(agente);await page.close();
 page=await context.newPage();page.on('pageerror',e=>erros.push(e.message));await page.goto(url+'?nova');
 await page.getByRole('button',{name:'Recuperar contexto'}).click();await page.getByRole('status').filter({hasText:'1 tarefa(s) alterada(s)'}).waitFor();
 check=page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true});assert.equal(await check.isChecked(),true);assert.equal(await page.getByLabel('Agente MCP autorizado').first().inputValue(),'');
 assert.equal(await page.getByRole('button',{name:'Enriquecer via plugin MCP',exact:true}).isDisabled(),true);
 assert.deepEqual(await page.evaluate(()=>window.chamadas.filter(x=>!['pode_administrar_loja','mcp_agentes_enriquecimento'].includes(x.fn))),[]);
 await page.goto(url+'?outro');await page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Recuperar contexto'}).isDisabled(),true);
 await page.goto(url+'?catalogo');check=page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true});await check.check();await page.getByRole('button',{name:'Salvar contexto atual'}).click();
 await page.reload();await page.getByRole('button',{name:'Recuperar contexto'}).click();
 await page.getByRole('status').filter({hasText:'Recorte recuperado por ID'}).waitFor();assert.equal(await page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).isChecked(),true);
 assert.equal(await page.getByRole('checkbox',{name:/Compartilhando a seleção/}).isChecked(),false);
 assert.ok(await page.evaluate(p=>window.consultas.some(x=>x.tab==='produtos'&&x.k==='id'&&x.ids.includes(p)),produto));
 await page.waitForTimeout(500);assert.deepEqual(await page.evaluate(()=>window.chamadas),[]);
 await page.getByRole('button',{name:'Abrir enriquecimento'}).click();assert.equal(await page.getByLabel('Agente MCP autorizado').inputValue(),'');assert.equal(await page.getByRole('button',{name:/Enriquecer selecionados via plugin MCP/}).isDisabled(),true);
 await page.goto(url+'?catalogo&inativo');await page.getByRole('button',{name:'Recuperar contexto'}).click();await page.getByRole('status').filter({hasText:'1 indisponível(is)'}).waitFor();assert.equal(await page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).isChecked(),false);assert.deepEqual(erros,[]);
 console.log('Contexto recuperável: fechamento/reabertura, mudança de tarefa, isolamento de usuário, recorte por ID, produto excluído e nenhum envio automático. SIMULADO.');
}finally{if(browser)await browser.close();server.kill('SIGTERM');await rm(fixture,{force:true})}
