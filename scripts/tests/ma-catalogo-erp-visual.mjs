// App real, sessão e respostas SINTÉTICAS. Nunca acessa o backend de produção.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/'),painel=root+'painel/';
const require=createRequire(painel+'package.json'),{chromium}=require('playwright');
const remoto=false,base='http://127.0.0.1:4256/conecta.html';
const servidor=remoto?null:spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4256'],{cwd:painel,stdio:'ignore'});
const L='aaaaaaaa-0000-0000-0000-000000000001',REF='dsfzhsrudriqkumtlqwj';
const sessao={access_token:'sintetico.sintetico.sintetico',refresh_token:'sintetico',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'11111111-1111-1111-1111-111111111111',aud:'authenticated',role:'authenticated',email:'teste@exemplo.invalid',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'}};
const loja={id:L,nome:'Mobis · DEMONSTRAÇÃO SINTÉTICA',slug:'mobis',perfil_ramo:'autopecas',ambiente:'teste',modo_venda:'whatsapp'};
const ATIVO='33333333-3333-3333-3333-333333333333',EXCLUIDO='44444444-4444-4444-4444-444444444444',PAUSADO='55555555-5555-5555-5555-555555555555';
const produtos=[
{id:ATIVO,sku:'SIM-ATIVO',nome:'Junta de cabeçote sintética',marca:'SABO TESTE',taxonomia_no_id:'n1',publicado:false,situacao:'A',preco:null,estoque:null},
{id:EXCLUIDO,sku:'SIM-EXCLUIDO',nome:'Junta excluída sintética',marca:'SABO TESTE',taxonomia_no_id:'n1',publicado:false,situacao:'E',preco:null,estoque:null},
{id:PAUSADO,sku:'SIM-PAUSADO',nome:'Filtro sintético',marca:'FILTRO TESTE',taxonomia_no_id:'n2',publicado:false,situacao:'A',preco:null,estoque:null}
];
const agente='oauth:77777777-7777-7777-7777-777777777777';
const envios=[];
const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','access-control-expose-headers':'content-range'};
let browser;const resultado=[];
async function preparar(context,autenticado=true){
 if(autenticado)await context.addInitScript(([k,v])=>localStorage.setItem(k,v),[`sb-${REF}-auth-token`,JSON.stringify(sessao)]);
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  // O Pages redireciona para o domínio próprio da loja (CNAME): mesmo build estático, não é rede externa.
  if(u.origin===new URL(base).origin)return route.continue();
  if(u.hostname!==REF+'.supabase.co'){await route.abort();throw Error('Rede não autorizada: '+u.hostname);}
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  let body=[],count=null;
  if(u.pathname==='/auth/v1/user')body=sessao.user;
  else if(u.pathname.endsWith('/rpc/mcp_agentes_enriquecimento'))body=[{agente,nome:'ChatGPT SIMULADO'}];
  else if(u.pathname.endsWith('/rpc/pode_administrar_loja'))body=true;
  else if(u.pathname.endsWith('/functions/v1/enriquecimento-fila')){
   const pedido=req.postDataJSON();envios.push(pedido);assert.equal(pedido.loja_id,L);
   const alvo={produto_id:ATIVO,tarefa_id:'88888888-8888-8888-8888-888888888888',sku:'SIM-ATIVO',nome:produtos[0].nome,bling_id:'123',tipo:'mcp:cadastro'};
   if(pedido.acao==='concessao_previa'){assert.equal(pedido.agente_mcp,agente);assert.deepEqual(pedido.produto_ids,[ATIVO]);assert.equal(pedido.confirmar,undefined);body={ok:true,tarefas:[alvo],ignoradas:[]};}
   else if(pedido.acao==='concessao_confirmar'){assert.equal(pedido.agente_mcp,agente);assert.deepEqual(pedido.previa,[alvo]);assert.deepEqual(pedido.campos,['codigo:oem']);assert.equal(pedido.confirmar,true);assert.equal(pedido.limite_dia,1);assert.equal(pedido.minutos,15);body={ok:true,concessao_id:'99999999-9999-9999-9999-999999999999',valido_ate:new Date(Date.now()+900000).toISOString()};}
   else if(pedido.acao==='concessao_listar')body={ok:true,concessoes:[]};
   else throw Error('Ação inesperada '+pedido.acao);
  }
  else if(u.pathname.endsWith('/functions/v1/assistente')){
   const a=JSON.parse(req.postData()||'{}').acao;
   assert.ok(['provedores','chat_config','chat_conversas','chat_listar','chat_mensagens'].includes(a),'Nenhuma execução automática: '+a);
   body=a==='provedores'?{verificado:true,provedores:[]}:a==='chat_config'?{persistente:false,bling:false,leitura_administrativa:false,retencao_dias:180}:{conversas:[],registros:[]};
  }else if(u.pathname.endsWith('/functions/v1/loja-publica')){
   const pedido=JSON.parse(req.postData()||'{}');
   assert.equal(pedido.slug,'mobis','prévia somente da loja Mobis selecionada');
   body={loja:{nome:loja.nome,slug:loja.slug,ambiente:'teste',whatsapp:null},
    produtos:[],total:0,pagina:1,por_pagina:24,banners:[],veiculos:[],categorias:[],
    layout:{blocos:['banner','montadoras','taxonomia','catalogo','empresa'],intervalo_segundos:6},paleta:null};
  }else if(u.pathname.endsWith('/rest/v1/lojas'))body=[loja];
  else if(u.pathname.endsWith('/rest/v1/produtos')){
   assert.equal(u.searchParams.get('loja_id'),'eq.'+L);body=req.method()==='HEAD'?[]:produtos;count=u.searchParams.get('publicado')?0:3;
  }else if(u.pathname.endsWith('/rest/v1/produto_aplicacoes')){
   assert.equal(u.searchParams.get('loja_id'),'eq.'+L);count=1;body=req.method()==='HEAD'?[]:[{produto_id:'p1',status:'aprovado',modelo:'HR',motorizacao:'D4CB',ano_inicial:2013,ano_final:2022}];
  }else if(u.pathname.endsWith('/rest/v1/aprovacoes')){assert.equal(u.searchParams.get('loja_id'),'eq.'+L);count=0;}
  else if(u.pathname.endsWith('/rest/v1/taxonomia_nos'))body=[{id:'n1',nome:'Motor',pai_id:null,slug:'motor',ordem:1},{id:'n2',nome:'Filtros',pai_id:null,slug:'filtros',ordem:2}];
  else if(u.pathname.endsWith('/rest/v1/produto_automacao'))body=[{produto_id:PAUSADO}];
  else if(u.pathname.endsWith('/rest/v1/produto_imagens')){assert.equal(u.searchParams.get('loja_id'),'eq.'+L);assert.ok(u.searchParams.get('aprovada')==='eq.true'||(u.searchParams.get('removida_em')==='is.null'&&u.searchParams.has('produto_id')),'imagens limitadas a produtos consultados');}
  else if(req.method()!=='GET'&&req.method()!=='HEAD')assert.ok(u.pathname.includes('/rest/v1/rpc/'),'Escrita inesperada '+u.pathname);
  return route.fulfill({status:200,contentType:'application/json',headers:{...headers,...(count===null?{}:{'content-range':`0-${Math.max(0,count-1)}/${count}`})},body:req.method()==='HEAD'?'':JSON.stringify(body)});
 });
}
try{
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true});await mkdir(root+'evidencias-estudio',{recursive:true});
 for(const [largura,rota] of [[390,'catalogo'],[1280,'catalogo-espelho']]){
  const context=await browser.newContext({viewport:{width:largura,height:900},serviceWorkers:'block'});await preparar(context);
  const page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
  await page.goto(base+'#/'+rota);
  const catalogo=page.locator('[data-catalogo-erp-layout="ma-display"]');await catalogo.waitFor();
  const acao=page.getByRole('button',{name:'Enriquecer catálogo',exact:true});await acao.waitFor();
  const ativo=page.getByRole('button',{name:'Enriquecer produto SIM-ATIVO'}),excluido=page.getByRole('button',{name:'Enriquecer produto SIM-EXCLUIDO'}),pausado=page.getByRole('button',{name:'Enriquecer produto SIM-PAUSADO'});
  await ativo.waitFor();assert.equal(await ativo.isEnabled(),true);assert.equal(await excluido.isDisabled(),true);assert.equal(await pausado.isDisabled(),true);
  await page.getByText('Produto excluído · não elegível',{exact:true}).waitFor();
  assert.ok(await catalogo.locator('[data-ma-icone="sistema.motor"]').count()>0);
  assert.equal(await catalogo.getByRole('group',{name:'Sistemas cadastrados'}).getByRole('button',{name:'Motor',exact:false}).count(),1);
  await page.getByLabel('Marca da autopeça').selectOption('SABO TESTE');assert.equal(await pausado.count(),0);
  await page.getByLabel('Marca da autopeça').selectOption('');await pausado.waitFor();
  await excluido.scrollIntoViewIfNeeded();const caixa=await acao.boundingBox();assert.ok(caixa&&caixa.y>=0&&caixa.y+caixa.height<=900,'ação global permanece visível durante rolagem');
  await page.screenshot({path:root+'evidencias-estudio/ma-catalogo-'+largura+'-SIMULADO.png'});
  await ativo.click();await page.getByText('Enriquecimento individual · SIM-ATIVO',{exact:true}).waitFor();
  assert.equal(await page.getByRole('radio',{name:'Selecionados (1)'}).isChecked(),true);
  assert.equal(await page.getByRole('radio',{name:/Todos os ativos/}).count(),0);
  assert.equal(await page.getByLabel('Máximo por confirmação').inputValue(),'1');
  const enviar=page.getByRole('button',{name:'Revisar concessão MCP (1 a 20 produtos)'});
  assert.equal(await enviar.isDisabled(),true);assert.equal(envios.length,largura===390?0:3);
  const agenteSelect=page.getByLabel('Agente MCP autorizado');await agenteSelect.locator('option').filter({hasText:'ChatGPT SIMULADO'}).waitFor({state:'attached'});await agenteSelect.selectOption(agente);
  assert.equal(await enviar.isEnabled(),true);await enviar.click();await page.getByRole('heading',{name:'Revise a concessão — nenhuma tarefa criada'}).waitFor();
  const confirmar=page.getByRole('button',{name:'Confirmar concessão explicitamente'});
  assert.equal(await confirmar.isDisabled(),true);
  assert.equal(envios.filter(x=>x.acao==='concessao_confirmar').length,largura===390?0:1);
  await page.getByRole('checkbox',{name:'Código OEM',exact:true}).check();await confirmar.scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'consentimento sem overflow');
  await page.screenshot({path:root+'evidencias-estudio/ma-concessao-'+largura+'-SIMULADO.png'});
  await confirmar.click();await page.getByRole('status').filter({hasText:'Concessão registrada'}).waitFor();
  await page.getByRole('heading',{name:'Concessões registradas'}).waitFor();
  await page.getByRole('button',{name:'Voltar ao lote'}).click();assert.equal(await page.getByText('Enriquecimento individual · SIM-ATIVO',{exact:true}).count(),0);
  assert.equal(await page.getByRole('radio',{name:'Selecionados (0)'}).isChecked(),true);
  assert.deepEqual(erros,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'sem overflow da página');
  await context.close();console.log('MA catálogo '+rota+' '+largura+'px: ícones, ação fixa, escopo individual e bloqueios OK. SIMULADO');
 }
 assert.deepEqual(envios.map(x=>x.acao),['concessao_previa','concessao_confirmar','concessao_listar','concessao_previa','concessao_confirmar','concessao_listar']);
}finally{await browser?.close();servidor?.kill('SIGTERM');}
