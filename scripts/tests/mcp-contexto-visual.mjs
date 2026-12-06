// Interface real; rede, loja e registros totalmente SIMULADOS.
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import {writeFile,rm} from 'node:fs/promises';import {spawn} from 'node:child_process';import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/'),painel=root+'painel/';
const {chromium}=createRequire(painel+'package.json')('playwright');
const fixture=painel+'.mcp-contexto-demo.html',url='http://127.0.0.1:4184/.mcp-contexto-demo.html';
const usuario='11111111-1111-1111-1111-111111111111',loja='22222222-2222-2222-2222-222222222222',produto='33333333-3333-3333-3333-333333333333',tarefa='44444444-4444-4444-4444-444444444444',nova='55555555-5555-5555-5555-555555555555',outro='66666666-6666-6666-6666-666666666666',agente='oauth:77777777-7777-7777-7777-777777777777';
await writeFile(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {Fila} from '/src/paginas/Fila.tsx';import {Catalogo} from '/src/paginas/Catalogo.tsx';import {supabase} from '/src/supabase.ts';import '/src/styles.css';
const q=new URLSearchParams(location.search);const p={id:'${produto}',sku:'SIM-001',nome:'Peça SIMULADA',situacao:q.has('inativo')?'E':'A',publicado:false,taxonomia_no_id:null,categoria_bling_id:null,preco:null,estoque:null};const t={id:q.has('nova')?'${nova}':'${tarefa}',produto_id:p.id,status:'na_fila',tentativas:0,criado_em:'2026-12-02',lease_ate:null};
window.chamadas=[];window.consultas=[];window.recibos=[];
const aplicacao={id:'99999999-9999-9999-9999-999999999999',produto_id:p.id,modelo:'Modelo CI',motorizacao:'D4CB 16V EURO 5',ano_inicial:2014,ano_final:2016,status:'a_confirmar',fonte:'Manual CI',codigo_oem:'CI-OEM',confianca:0.4,mcp_tarefa_id:t.id,mcp_tentativa:1};
const fonteId='88888888-8888-8888-8888-888888888888';
const recibo={loja_id:'${loja}',tarefa_id:t.id,ferramenta:'conecta.aplicacao.evidencia',decisao:'permitida',entrada:{produto_id:q.has('divergente')?'outro':p.id,tentativa:1,fonte_id:fonteId,versao:'Versão CI',mercado:'BR',regime:'importado',tipo_ano:'comercializacao_brasil',localizador:'Manual CI'},saida:{aplicacao_id:aplicacao.id,status:'a_confirmar',aprovacao_automatica:false,fonte_conteudo_verificado:false,confronto_fisico:'indeterminado',finalidade_fonte:{fonte_id:fonteId,estado:'classificacao_a_confirmar',canal:'epc_oem',categoria:'tecnica_a_atestar',prova_aplicacao:false,homologada:false,conteudo_verificado:false}}};
supabase.from=(tab)=>{const filtros={};const query={select:()=>query,eq:(k,v)=>{filtros[k]=v;return query},like:()=>query,order:()=>query,range:()=>query,limit:()=>query,is:()=>query,or:()=>query,in:(k,ids)=>{window.consultas.push({tab,k,ids});return query},then:(ok,err)=>{if(tab==='agente_chamadas_ferramenta')window.recibos.push(filtros);return Promise.resolve({data:tab==='produtos'?[p]:tab==='enriquecimento_tarefas'?[t]:q.has('recibo')&&tab==='produto_aplicacoes'?[aplicacao]:q.has('recibo')&&tab==='agente_chamadas_ferramenta'?[recibo]:[],count:tab==='produtos'?1:0,error:null}).then(ok,err)}};return query};
supabase.rpc=async(fn,args)=>{window.chamadas.push({fn,args});if(fn.startsWith('mcp_contexto_dispositivo_')){const r=await fetch('https://mcp.local.invalid/contexto/'+fn,{method:'POST',body:JSON.stringify({args,usuario:q.has('outro')?'${outro}':'${usuario}'})});return {data:await r.json(),error:r.ok?null:'simulado'}}return {data:fn==='pode_administrar_loja'?true:fn==='mcp_agentes_enriquecimento'?[{agente:'${agente}',nome:'ChatGPT SIMULADO'}]:null,error:null}};
supabase.functions.invoke=async(fn,args)=>{window.chamadas.push({fn,args});return {data:{ok:true,tarefas:[],ignoradas:[]},error:null}};
const props={loja:{id:'${loja}',nome:'Loja SIMULADA',perfil_ramo:'autopecas'},usuarioId:q.has('outro')?'${outro}':'${usuario}'};
createRoot(document.getElementById('root')).render(React.createElement(q.has('catalogo')?Catalogo:Fila,props));
</script>`);
const server=spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4184'],{cwd:painel,stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok)break}catch{}await new Promise(ok=>setTimeout(ok,100))}
 browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000}});const erros=[];
 const nuvem=new Map(),gravacoes=[];
 const roteador=async route=>{const u=new URL(route.request().url());if(u.hostname==='127.0.0.1'&&u.pathname==='/src/config.ts')return route.fulfill({contentType:'application/javascript',body:"export const SUPABASE_URL='https://mcp.local.invalid';export const SUPABASE_CHAVE_PUBLICAVEL='publica-sintetica';"});if(u.hostname==='127.0.0.1')return route.continue();
 if(u.hostname!=='mcp.local.invalid'||!u.pathname.startsWith('/contexto/'))return route.abort();
 const {args,usuario:uid}=route.request().postDataJSON();assert.equal(args.p_loja,loja);assert.ok(['fila','catalogo'].includes(args.p_tela));
 const k=uid+':'+args.p_tela,antigo=nuvem.get(k)??{revisao:0,contexto:null};let r;
 if(u.pathname.endsWith('_ler'))r={ok:true,...antigo};
 else if(args.p_revisao!==antigo.revisao)r={ok:false,motivo:'conflito'};
 else{assert.deepEqual(Object.keys(args).sort(),['p_contexto','p_loja','p_revisao','p_tela']);if(args.p_contexto)assert.deepEqual(Object.keys(args.p_contexto).sort(),['busca','ficha','filtro','lote','modo','produtos','tarefas']);const n={revisao:antigo.revisao+1,contexto:args.p_contexto?{...args.p_contexto,versao:1,salvoEm:Date.now()}:null};nuvem.set(k,n);gravacoes.push(n);r={ok:true,...n};}
 return route.fulfill({headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(r)});
 };
 await context.route('**/*',roteador);
 let page=await context.newPage();page.on('pageerror',e=>erros.push(e.message));await page.goto(url);
 let check=page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true});await check.check();await page.getByRole('button',{name:'Salvar contexto atual'}).click();
 await page.getByLabel('Agente MCP autorizado').first().selectOption(agente);await page.close();
 page=await context.newPage();page.on('pageerror',e=>erros.push(e.message));await page.goto(url+'?nova');
 await page.getByRole('button',{name:'Recuperar contexto'}).click();await page.getByRole('status').filter({hasText:'1 tarefa(s) alterada(s)'}).waitFor();
 check=page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true});assert.equal(await check.isChecked(),true);assert.equal(await page.getByLabel('Agente MCP autorizado').first().inputValue(),'');
 assert.equal(await page.getByRole('button',{name:'Revisar concessão MCP (1 a 20 produtos)',exact:true}).isDisabled(),true);
 assert.deepEqual(await page.evaluate(()=>window.chamadas.filter(x=>!['pode_administrar_loja','mcp_agentes_enriquecimento'].includes(x.fn))),[]);
 await page.goto(url+'?outro');await page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Recuperar contexto'}).isDisabled(),true);
 await page.goto(url+'?catalogo');check=page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true});await check.check();await page.getByRole('button',{name:'Salvar contexto atual'}).click();
 await page.reload();await page.getByRole('button',{name:'Recuperar contexto'}).click();
 await page.getByRole('status').filter({hasText:'Recorte recuperado por ID'}).waitFor();assert.equal(await page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).isChecked(),true);
 assert.equal(await page.getByRole('checkbox',{name:/Compartilhando a seleção/}).isChecked(),false);
 assert.ok(await page.evaluate(p=>window.consultas.some(x=>x.tab==='produtos'&&x.k==='id'&&x.ids.includes(p)),produto));
 await page.waitForTimeout(500);assert.deepEqual(await page.evaluate(()=>window.chamadas.filter(x=>x.fn!=='ma_catalogo_facetas')),[]);
 await page.getByRole('button',{name:'Abrir enriquecimento'}).click();assert.equal(await page.getByLabel('Agente MCP autorizado').inputValue(),'');assert.equal(await page.getByRole('button',{name:'Revisar concessão MCP (1 a 20 produtos)'}).isDisabled(),true);
 await page.goto(url+'?catalogo&inativo');await page.getByRole('button',{name:'Recuperar contexto'}).click();await page.getByRole('status').filter({hasText:'1 indisponível(is)'}).waitFor();assert.equal(await page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).isChecked(),false);assert.deepEqual(erros,[]);
 // Dois perfis de navegador independentes, desktop e celular: sem localStorage compartilhado.
 await page.goto(url);page.on('dialog',d=>void d.accept());
 await page.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).check();
 await page.getByRole('button',{name:'Salvar contexto atual'}).click();
 await page.getByRole('button',{name:'Consultar nuvem'}).click();
 await page.getByRole('status').filter({hasText:'Nenhum contexto válido na nuvem'}).waitFor();
 await page.getByRole('button',{name:'Enviar contexto salvo à nuvem'}).click();
 await page.getByRole('status').filter({hasText:'Contexto sincronizado na revisão 1'}).waitFor();
 const celular=await browser.newContext({viewport:{width:390,height:844}});await celular.route('**/*',roteador);
 const mobile=await celular.newPage();mobile.on('pageerror',e=>erros.push(e.message));mobile.on('dialog',d=>void d.accept());
 await mobile.goto(url);await mobile.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).waitFor();
 assert.equal(await mobile.getByRole('button',{name:'Recuperar contexto'}).isDisabled(),true);
 await mobile.getByRole('button',{name:'Carregar contexto da nuvem'}).click();
 await mobile.getByRole('status').filter({hasText:'Contexto recebido'}).waitFor();
 assert.equal(await mobile.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).isChecked(),false);
 await mobile.getByRole('button',{name:'Recuperar contexto'}).click();
 await mobile.getByRole('status').filter({hasText:'1 produto(s) conferido(s)'}).waitFor();
 assert.equal(await mobile.getByRole('checkbox',{name:'Selecionar SIM-001',exact:true}).isChecked(),true);
 assert.equal(await mobile.getByLabel('Agente MCP autorizado').first().inputValue(),'');
 assert.equal(await mobile.getByRole('button',{name:'Revisar concessão MCP (1 a 20 produtos)',exact:true}).isDisabled(),true);
 await mobile.getByLabel('Buscar SKU ou produto').fill('SIM');
 await mobile.getByRole('button',{name:'Enviar contexto salvo à nuvem'}).click();
 await mobile.getByRole('status').filter({hasText:'Contexto sincronizado na revisão 2'}).waitFor();
 await page.getByRole('button',{name:'Enviar contexto salvo à nuvem'}).click();
 await page.getByRole('status').filter({hasText:'Conflito: outro dispositivo mudou a revisão'}).waitFor();
 assert.equal(gravacoes.length,2);assert.equal(await page.getByRole('button',{name:'Recuperar contexto'}).isEnabled(),true);
 await page.getByRole('button',{name:'Consultar nuvem'}).click();
 await page.getByRole('status').filter({hasText:'Revisão 2 disponível na nuvem'}).waitFor();
 await page.getByRole('button',{name:'Apagar contexto na nuvem'}).click();
 await page.getByRole('status').filter({hasText:'Contexto da nuvem apagado'}).waitFor();
 assert.equal(gravacoes.length,3);assert.equal(gravacoes[2].contexto,null);
 await mobile.getByRole('button',{name:'Enviar contexto salvo à nuvem'}).click();
 await mobile.getByRole('status').filter({hasText:'Conflito: outro dispositivo mudou a revisão'}).waitFor();assert.equal(gravacoes.length,3);
 for(const p of [page,mobile])assert.deepEqual(await p.evaluate(()=>window.chamadas.filter(x=>!['pode_administrar_loja','mcp_agentes_enriquecimento','mcp_contexto_dispositivo_ler','mcp_contexto_dispositivo_gravar'].includes(x.fn))),[]);
 assert.deepEqual(erros,[]);
 // Mesmo componente da fila, consulta explícita, sem aprovação ou escrita.
 for(const [pg,largura] of [[page,1440],[mobile,390]]){
  await pg.goto(url+'?recibo');await pg.getByRole('button',{name:/SIM-001 Peça SIMULADA/}).click();
  const ficha=pg.getByRole('dialog',{name:'Ficha completa de aprovação'});
  await ficha.getByRole('button',{name:'Consultar recibo documental'}).waitFor();
  assert.deepEqual(await pg.evaluate(()=>window.recibos),[]);
  await ficha.getByRole('button',{name:'Consultar recibo documental'}).click();
  const recibo=ficha.getByRole('region',{name:'Recibo documental da aplicação'});
  await recibo.getByText(/Finalidade documental:.*epc_oem.*tecnica_a_atestar/).waitFor();
  await recibo.getByText(/Conteúdo da fonte não verificado/).waitFor();
  assert.deepEqual(await pg.evaluate(()=>window.recibos),[{loja_id:loja,tarefa_id:tarefa,ferramenta:'conecta.aplicacao.evidencia',decisao:'permitida','saida->>aplicacao_id':'99999999-9999-9999-9999-999999999999'}]);
  assert.equal(await recibo.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'recibo sem overflow '+largura);
  await ficha.getByRole('button',{name:'Fechar recibo documental'}).click();assert.equal(await recibo.count(),0);
  await pg.goto(url+'?recibo&divergente');await pg.getByRole('button',{name:/SIM-001 Peça SIMULADA/}).click();
  await pg.getByRole('button',{name:'Consultar recibo documental'}).click();
  await pg.getByText('Recibo não confirmado, ausente ou divergente. Não presumir evidência.',{exact:true}).waitFor();
  assert.equal(await pg.getByRole('region',{name:'Recibo documental da aplicação'}).count(),0);
 }
 assert.deepEqual(erros,[]);await celular.close();
 console.log('META recibo documental: consulta sob demanda, filtros exatos, divergência recusada em desktop e 390px. SIMULADO.');
 console.log('Contexto recuperável + nuvem: dois navegadores independentes, conflito de revisão, exclusão versionada, isolamento e nenhuma tarefa enviada. SIMULADO.');
}finally{if(browser)await browser.close();server.kill('SIGTERM');await rm(fixture,{force:true})}
