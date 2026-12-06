// App real, sessão e respostas SINTÉTICAS. Nunca acessa o backend de produção.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/'),painel=root+'painel/';
const require=createRequire(painel+'package.json'),{chromium}=require('playwright');
const remoto=false,base='http://127.0.0.1:4257/conecta.html';
const servidor=remoto?null:spawn(process.execPath,[painel+'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4257'],{cwd:painel,stdio:'ignore'});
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
const envios=[],consultas=[];const MOTOR='11111111-2222-3333-4444-555555555555',JUNTA='22222222-2222-3333-4444-555555555555',MONT='33333333-2222-3333-4444-555555555555';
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
  else if(u.pathname.endsWith('/rpc/ma_catalogo_facetas')){
    const f=req.postDataJSON();consultas.push(f);assert.equal(f.p_loja,L);
    const selecionou=!!(f.p_marca||f.p_montadora||f.p_categoria);
    body={ok:true,total:selecionou?1:102,ids:selecionou?[ATIVO]:[ATIVO,PAUSADO],marcas:[{id:'sabo teste',nome:'SABO TESTE',total:1,logo:null}],montadoras:[{id:MONT,nome:'Hyundai TESTE',total:1,logo:null}],categorias:[{id:MOTOR,pai_id:null,nome:'Motor',slug:'motor',total:1},{id:JUNTA,pai_id:MOTOR,nome:'Juntas',slug:'juntas-retentores',total:1}]};
  }
  else if(u.pathname.endsWith('/rpc/mcp_agentes_enriquecimento'))body=[{agente,nome:'ChatGPT SIMULADO'}];
  else if(u.pathname.endsWith('/rpc/pode_administrar_loja'))body=true;
  else if(u.pathname.endsWith('/functions/v1/enriquecimento-fila')){const pedido=req.postDataJSON();envios.push(pedido);assert.equal(pedido.loja_id,L);assert.equal(pedido.acao,'enfileirar_mcp');assert.equal(pedido.escopo,'selecionados');assert.equal(pedido.agente_mcp,agente);assert.equal(pedido.confirmar,true);assert.deepEqual(pedido.produto_ids,[ATIVO]);assert.equal(pedido.limite,1);body={ok:true,tarefas:[{id:'simulado'}],ignoradas:[]};}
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
   assert.equal(u.searchParams.get('loja_id'),'eq.'+L);const ids=u.searchParams.get('id');body=req.method()==='HEAD'?[]:ids?produtos.filter(p=>ids.includes(p.id)):produtos.filter(p=>p.id!==ATIVO);count=body.length;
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
 for(const largura of [390,1280]){
  const context=await browser.newContext({viewport:{width:largura,height:900},serviceWorkers:'block'});await preparar(context);
  const page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));await page.goto(base+'#/catalogo');
  const filtros=page.getByRole('region',{name:'Filtros globais MA Display'});await filtros.waitFor();
  const alvo=page.getByRole('button',{name:'Enriquecer produto SIM-ATIVO'});
  assert.equal(await alvo.count(),0);
  await filtros.getByRole('button',{name:/Hyundai TESTE/}).click();await alvo.waitFor();
  assert.ok(consultas.some(c=>c.p_montadora===MONT));assert.equal(await alvo.isEnabled(),true);
  await filtros.getByRole('button',{name:'Expandir Motor'}).click();
  await filtros.getByRole('button',{name:/Juntas/}).click();
  await alvo.waitFor();assert.ok(consultas.some(c=>c.p_categoria===JUNTA&&c.p_montadora===MONT));
  await filtros.getByRole('button',{name:/SABO TESTE/}).click();await alvo.waitFor();
  assert.ok(consultas.some(c=>c.p_marca==='sabo teste'&&c.p_categoria===JUNTA&&c.p_montadora===MONT));
  assert.equal(envios.length,0);assert.ok(await filtros.locator('[data-midia-estado="nome-textual"]').count()>=2);
  await page.screenshot({path:root+'evidencias-estudio/ma-facetas-'+largura+'-SIMULADO.png'});
  assert.deepEqual(erros,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await context.close();console.log('Filtros globais MA '+largura+'px: RPC combinado, resultado fora da página original, cascata e nenhum envio MCP. SIMULADO');
 }
}finally{await browser?.close();servidor?.kill('SIGTERM');}
