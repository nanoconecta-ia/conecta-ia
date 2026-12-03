// Regressão visual REAL do novo layout comercial Mobis, sem dados de clientes nem API Bling real.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url)),painel=root+"painel/";
const require=createRequire(painel+"package.json"),{chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const base="http://127.0.0.1:4243";
const payload={
  loja:{nome:"Mobis Autopeças — TESTE SINTÉTICO",slug:"mobis",ambiente:"teste",modo_venda:"catalogo",whatsapp:"5562991654515",venda_habilitada:false},
  produtos:[],banners:[],veiculos:[],categorias:[],total:0,pagina:1,por_pagina:24,
  politicas:null
};
const server=spawn(process.execPath,[painel+"node_modules/vite/bin/vite.js","--host","127.0.0.1","--port","4243"],{cwd:painel,stdio:"ignore"});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(base+"/")).ok)break}catch{}await new Promise(r=>setTimeout(r,110))}
 browser=await chromium.launch({headless:true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
 await mkdir(root+"evidencias-chat",{recursive:true});
 for(const width of [360,390,412,768,1280,1920]){
  const context=await browser.newContext({viewport:{width,height:844}});
  const page=await context.newPage(),errors=[],requests=[];
  page.on("pageerror",err=>errors.push(err.message));
  await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.hostname==="127.0.0.1")return route.continue();
   if(url.hostname.endsWith("supabase.co")&&url.pathname.endsWith("/functions/v1/loja-publica")){
     const body=JSON.parse(req.postData()||"{}");requests.push(body);
     return route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({...payload,layout:{blocos:["montadoras","banner","taxonomia","catalogo","empresa"],intervalo_segundos:6}})});
   }
   // Nenhum contato com plataformas reais neste teste.
   return route.abort();
  });
  await page.goto(base+"/#/loja/mobis");
  await page.locator('[data-mobis-layout="aprovado-v2"]').waitFor({state:"visible",timeout:20000});
  assert.equal(await page.locator('[data-mobis-palette="branco-gelo"]').count(),1,"tema oficial branco-gelo ativo");
  // Modelo claro v4: banner fluido com a imagem do veículo correto de cada modelo; sem as fotos do Wikimedia nem mascotes.
  assert.equal(await page.locator('[data-mobis-visual="claro-v4"]').count(),1,"layout claro aplicado");
  const hero=page.locator('.gcv3');
  await hero.waitFor();
  const origens=[];
  for(let i=0;i<3;i++){
    const foto=hero.locator('.gcv3-midia img');
    await foto.waitFor();
    await foto.evaluate(async img=>{if(!img.complete)await new Promise((ok,erro)=>{img.addEventListener('load',ok,{once:true});img.addEventListener('error',erro,{once:true});});});
    assert.equal(await foto.evaluate(img=>img.naturalWidth>0),true,"foto real de veículo carrega");
    origens.push(await foto.getAttribute('src'));
    await hero.getByRole('button',{name:'Próximo destaque'}).click();
  }
  assert.equal(new Set(origens).size,3,"três veículos diferentes passam pelo carrossel");
  assert.equal(await page.locator('img[src*="veiculos-reais"],img[src*="mascotes"],img[src*="nano-equipe"]').count(),0,"sem as fotos do Wikimedia nem mascotes na loja");
  assert.equal(await page.locator('.mbi,.mgv,.m3-hero,.m3-faixa-sistemas').count(),0,"blocos duplicados removidos");
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.mobis-v2')).backgroundColor),'rgb(244, 246, 249)',"fundo gelo oficial V3");
  assert.equal(await page.locator('.ms-cabecalho').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(17, 22, 28)',"masthead grafite oficial #1F2327 da V3");
  const caixa=await hero.boundingBox();
  assert.ok(caixa&&caixa.width>0&&caixa.width<=width,"banner contido no console HMI em "+width+"px");
  assert.equal(await page.locator('[data-mobis-modelo="tecnico"][data-ma-comercial="cascata"] .ma-comercial-grade').count(),1,"Técnico usa cascata lateral");
  const lateral=await page.locator(".ma-comercial-lateral").boundingBox(),centro=await page.locator(".ma-comercial-centro").boundingBox();
  assert.ok(lateral&&centro);
  if(width>1000)assert.ok(lateral.x+lateral.width<=centro.x+1,"desktop lateral esquerda");
  else assert.ok(centro.y+centro.height<=lateral.y+1,"mobile empilhado");
  assert.equal(await page.locator(".ma-comercial-lateral .ms-encontrar form").count(),1,"filtros na lateral");
  const atalhos=page.locator(".ma-comercial-atalhos-mobile");
  assert.equal(await atalhos.isVisible(),width<=1000,"atalhos apenas em tela empilhada");
  if(width<=1000){await atalhos.getByRole("button",{name:"Ver produtos",exact:true}).click();await page.locator("#m2-catalogo").waitFor({state:"visible"});await page.locator("#ms-buscar").scrollIntoViewIfNeeded();}

  const gaveta=page.locator(".ma-gaveta-veiculo");
  assert.equal(await gaveta.evaluate(el=>el.open),width>1000,"gaveta inicia recolhida no mobile");
  assert.equal(await page.locator(".ma-comercial-subcategorias").count(),0,"sem cascata vazia");
  if(width<=1000)await gaveta.locator("summary").click();
  const listaLateral=page.locator(".ma-comercial-lateral .ms-departamentos-lista");
  assert.equal(await listaLateral.evaluate(el=>getComputedStyle(el).display),"grid","cascata não pode herdar faixa flex horizontal");
  const medidasLateral=await listaLateral.locator("button").evaluateAll(els=>els.map(el=>{
    const label=el.querySelector(":scope > span:nth-child(2)");
    return {x:el.offsetLeft,y:el.offsetTop,w:el.clientWidth,nome:label?.textContent,label:label?.getBoundingClientRect().width??0,semCorte:!!label&&label.scrollWidth<=label.clientWidth+1};
  }));
  assert.equal(medidasLateral.length,7);
  const placasLaterais=await listaLateral.locator("button").evaluateAll(els=>els.map(el=>{
    const placa=el.querySelector(":scope > :first-child .ma-icone")??el.firstElementChild;
    const label=el.querySelector(":scope > span:nth-child(2)");
    if(!placa||!label)return {ok:false,nome:label?.textContent};
    const b=el.getBoundingClientRect(),p=placa.getBoundingClientRect(),l=label.getBoundingClientRect();
    return {nome:label.textContent,ok:p.left>=b.left-1&&p.top>=b.top-1&&p.right<=l.left+1&&p.bottom<=b.bottom-3&&p.width<=40&&p.height<=40&&p.width>=30&&p.height>=30,placa:[p.width,p.height],distancia:l.left-p.right,folgaInferior:b.bottom-p.bottom};
  }));
  assert.ok(placasLaterais.every(p=>p.ok),"placas contidas sem sobreposição em "+width+"px: "+JSON.stringify(placasLaterais));
  assert.ok(medidasLateral.every(m=>m.w>=110&&m.label>=65&&m.semCorte),"rótulos de departamentos sem compressão em "+width+"px: "+JSON.stringify(medidasLateral));
  if(width>1000){
    assert.ok(medidasLateral.every((m,i)=>i===0||m.y>medidasLateral[i-1].y),"departamentos em linhas verticais no desktop");
  }else{
    // Em mobile/tablet a grade comercial usa duas colunas para reduzir rolagem.
    // Verificar geometria real, sequência em pares e ausência de sobreposição.
    const caixas=await listaLateral.locator("button").evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom};}));
    for(let i=0;i<caixas.length;i++){
      const atual=caixas[i];
      if(i%2===1){
        const esquerda=caixas[i-1];
        assert.ok(Math.abs(atual.y-esquerda.y)<=1&&atual.x>=esquerda.right-1,"duas colunas sem sobreposição em "+width+"px");
      }else if(i>0){
        const anterior=caixas.slice(i-2,i);
        assert.ok(atual.y>=Math.max(...anterior.map(b=>b.bottom))-1&&Math.abs(atual.x-caixas[0].x)<=1,"próxima linha sem sobreposição em "+width+"px");
      }
    }
  }

  assert.equal(await hero.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,"banner sem estouro lateral em "+width+"px");

  assert.equal(await page.locator('.ms-departamentos-lista button').count(),7,"sete departamentos com ícones oficiais V3");
   assert.equal(await page.locator('.ms-aplicacoes .ms-linha,.ms-abertura,.ms-consulta-rodape').count(),0,"sem linhas, abertura ou faixa de contato duplicadas");
  assert.ok((await hero.locator("h1").innerText()).length>5,"carrossel tem chamada real");
  assert.ok((await hero.locator(".gcv3-copy p").innerText()).length<150,"texto comercial curto");
  await page.getByText(/Itens em organização por aplicação aprovada/).waitFor({timeout:10000});
  assert.equal(await page.locator('.ms-pesquisa').count(),1,"somente uma busca textual V3");
  // Contrato mobile: campo e CTA lado a lado, checkbox integrado e placeholder legível.
  if(width<=1000){
    const pesquisa=page.locator(".ms-cabecalho .ms-pesquisa");
    await page.evaluate(()=>document.fonts.ready);
    const medirBusca=()=>pesquisa.evaluate(form=>{
      const campo=form.querySelector('input[type="search"]'), botao=form.querySelector('button[type="submit"]');
      const exato=form.querySelector(".ms-codigo-exato");
      const c=campo.getBoundingClientRect(), b=botao.getBoundingClientRect(), x=exato.getBoundingClientRect(), f=form.getBoundingClientRect();
      const estilo=getComputedStyle(campo), placeholder=getComputedStyle(campo,"::placeholder");
      const ctx=document.createElement("canvas").getContext("2d");
      ctx.font=[placeholder.fontStyle,placeholder.fontWeight,placeholder.fontSize,placeholder.fontFamily].join(" ");
      const texto=ctx.measureText(campo.placeholder).width;
      const disponivel=campo.clientWidth-parseFloat(estilo.paddingLeft)-parseFloat(estilo.paddingRight);
      return {alinhado:Math.abs(c.y-b.y)<=1&&c.right<=b.left+1&&x.top>=Math.max(c.bottom,b.bottom)-1,
        contido:c.left>=f.left&&b.right<=f.right&&x.right<=f.right&&form.scrollWidth<=form.clientWidth+1,
        toque:c.height>=44&&b.height>=44&&x.height>=44,texto,disponivel};
    });
    for(const exata of [false,true]){
      await pesquisa.locator('.ms-codigo-exato input').setChecked(exata);
      const m=await medirBusca();
      assert.ok(m.alinhado&&m.contido&&m.toque,"busca mobile com CTA e campo na mesma linha "+width+"px: "+JSON.stringify(m));
      assert.ok(m.texto<=m.disponivel,"placeholder sem corte "+width+"px: "+JSON.stringify(m));
    }
    await pesquisa.locator('.ms-codigo-exato input').uncheck();
  }
  // Hierarquia tipográfica: display nos títulos, texto normal nas ações e campos.
  for(const sel of [".ma-hmi-categorias h2",".ms-encontrar-titulo h2"]){
    assert.equal(await page.locator(sel).first().evaluate(el=>getComputedStyle(el).fontStyle),"normal","título de seção "+sel);
  }
  for(const sel of [".ms-pesquisa input[type=search]",".ms-pesquisa button[type=submit]",".ms-menu .ms-departamentos"]){
    assert.equal(await page.locator(sel).first().evaluate(el=>getComputedStyle(el).fontStyle),"normal","controle legível "+sel);
  }

  // Mesmo componente e placa MA Display do painel: ações comerciais mantêm os rótulos.
  for(const [sel,nome] of [
    ['.ms-pesquisa button[type="submit"]','busca'],
    ['.ms-menu .ms-departamentos','menu'],
    ['.ms-encontrar button[type="submit"]','filtro'],
    ['.ms-encontrar .ms-limpar-filtros','atualizar'],
    ['.gcv3-navegacao button[aria-label="Destaque anterior"]','seta-esquerda'],
    ['.gcv3-navegacao button[aria-label="Próximo destaque"]','seta-direita']
  ]){
    const controle=page.locator(sel),glifo=controle.locator('[data-ma-controle="'+nome+'"]');
    assert.equal(await glifo.isVisible(),true,'glifo da loja '+nome+' '+width);
    const caixa=await glifo.boundingBox(),alvo=await controle.boundingBox();
    assert.ok(caixa&&caixa.width>=16&&caixa.width<=24&&caixa.height>=16&&caixa.height<=24,'glifo limpo 16–24px '+nome);
    assert.ok(alvo&&alvo.height>=44,'alvo de toque '+nome);
    assert.equal(await glifo.getAttribute('aria-hidden'),'true','sem duplicar nome acessível');
  }

  assert.equal(await page.locator('.ms-encontrar form').count(),1,"somente um formulário de aplicação");
  assert.equal(await page.locator('.m2-search,.m2-filtros').count(),0,"formulários extras antigos ausentes");
  await page.locator('.ms-codigo-exato input[type="checkbox"]').check();
  assert.equal(await page.locator('.ms-codigo-exato input[type="checkbox"]').isChecked(),true,"busca de código exato disponível");
  await page.locator('#ms-buscar').fill('CI000120');
  const respostaCodigo=page.waitForResponse(resp=>resp.url().includes('/loja-publica')&&(resp.request().postData()||'').includes('"q":"CI000120"')&&(resp.request().postData()||'').includes('"referencia_exata":true'));
  await page.locator('.ms-pesquisa button[type="submit"]').click();
  await respostaCodigo;
  assert.ok(requests.some(x=>x.q==='CI000120'&&x.referencia_exata===true),'busca de referência exata chega ao servidor');
  await page.locator('.ms-codigo-exato input[type="checkbox"]').uncheck();
  await page.locator('#ms-buscar').fill('');

  // V3 enxuta: não montar os três grupos legados enviados nas capturas pelo proprietário.
  for(const bloco of ["cabecalho","banner","filtros","produtos","rodape"]){
    assert.equal(await page.locator('[data-bloco="'+bloco+'"]').count(),1,"bloco aprovado "+bloco);
  }
  for(const bloco of ["montadoras","taxonomia"]){
    assert.equal(await page.locator('[data-bloco="'+bloco+'"]').count(),0,"bloco legado "+bloco+" ausente");
  }
  assert.equal(await page.locator(".m4-montadora-item,.m4-taxonomia-item").count(),0,"grades antigas não montadas");
  assert.equal(await page.locator("#m2-atendimento,.m2-contato-form,#m2-lista").count(),0,"consulta e lista duplicadas removidas");
  assert.equal(await page.locator(".ms-departamentos-lista button").count(),7,"departamentos modernos mantidos");
  // Não deve haver link de ícone para WhatsApp, mesmo quando categorias da API estão vazias.
  for(const [chave,nome] of [["motor","Motor"],["cabecote","Cabeçote"],["suspensao","Suspensão"],["transmissao","Transmissão"],["eletrica","Elétrica"],["carroceria","Carroceria"],["acessorios","Acessórios"]]){
    const botao=page.getByRole("button",{name:"Filtrar produtos de "+nome,exact:true});
    const resposta=page.waitForResponse(resp=>resp.url().includes("/loja-publica") && (resp.request().postData()||"").includes('"categoria":"'+chave+'"'));
    await botao.click();await resposta;
    assert.equal(await botao.getAttribute("aria-pressed"),"true","departamento ativo "+nome);
    assert.equal(await page.getByLabel("Sistema / categoria",{exact:true}).inputValue(),chave,"categoria selecionada "+nome);
    assert.ok(page.url().includes("#/loja/mobis"),"o departamento não navega ao WhatsApp");
  }
  assert.equal(await page.locator(".m2-estado-compacto").count(),0,"sem cartão redundante de WhatsApp");
  assert.ok((await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href")).includes("mobis-falcon-m.svg"),"favicon oficial V3 configurado");
 
  assert.equal(await page.locator(".ms-encontrar form").count(),1,"filtro hierárquico preservado sem duplicação");
  assert.equal(await page.locator(".m4-linha-card,.m2-veiculo-grade").count(),0,"outras grades duplicadas ausentes");
  assert.equal(await page.locator(".gcv3-etiqueta-flash").count(),0,"sem campanha ativa não há oferta Flash fictícia");

  // As redes oficiais são links DIRETOS para os perfis corretos, com cores de marca.
  const canais=page.locator(".m4-rodape-canais");
  assert.equal(await canais.locator("a.m4-canal").count(),3,"rodapé com Facebook, Instagram e WhatsApp oficiais");
  assert.equal(await canais.locator(".m4-canal svg").count(),3,"três símbolos SVG locais, sem dependências externas");
  assert.ok((await canais.locator(".m4-canal-facebook").getAttribute("href")).includes(
    "facebook.com/profile.php?id=119574083114811"),
    "link da página Facebook principal escolhida, não de outras páginas ou botão de compartilhar");
  assert.equal(await canais.locator(".m4-canal-instagram").getAttribute("href"),
    "https://www.instagram.com/mobisautopartsgoias/","Instagram escolhido pelo proprietário");
  assert.ok((await canais.locator(".m4-canal-whatsapp").getAttribute("href")).startsWith(
    "https://wa.me/5562991654515?"),"número WhatsApp vem do cadastro da loja");
  assert.equal(await canais.locator(".m4-canal-facebook .m4-canal-icone").evaluate(el=>getComputedStyle(el).backgroundColor),
    "rgb(24, 119, 242)","azul oficial Facebook");
  assert.match(await canais.locator(".m4-canal-instagram .m4-canal-icone").evaluate(el=>getComputedStyle(el).backgroundImage),
    /linear-gradient/,"Instagram com gradiente de marca");
  assert.equal(await canais.locator(".m4-canal-whatsapp .m4-canal-icone").evaluate(el=>getComputedStyle(el).backgroundColor),
    "rgb(37, 211, 102)","verde oficial WhatsApp");
  assert.equal(await page.locator(".m4-rodape-wa").count(),0,"sem botão WhatsApp duplicado no rodapé");
  for(const link of await canais.locator("a.m4-canal").all()){
    assert.equal(await link.getAttribute("target"),"_blank","canais abrem sem substituir a loja");
    assert.match(await link.getAttribute("rel"),/noopener/,"proteção ao abrir nova aba");
    const tamanho=await link.boundingBox();
    assert.ok(tamanho && tamanho.height>=44 && tamanho.width>=44,"área tocável acessível dos canais");
  }
  assert.equal(await page.locator(".v-rodape-privacidade-bloco").count(),0,"rodapé enxuto: políticas ficam na página institucional, não no rodapé");
  assert.equal(await page.locator(".v-rodape-privacidade-bloco button").count(),0,"sem política aprovada não publica texto inventado");
  assert.equal(new Set(origens).size,3,"rotacao exibe fotografias distintas por modelo");
  assert.equal(await page.locator(".v-hero").count(),0,"layout antigo não é renderizado");
  assert.equal(await page.locator(".m2-aviso-teste").count(),0,"aviso de teste removido da vitrine (pedido do dono)");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,
    "sem rolagem horizontal para "+width+"px");
  assert.deepEqual(errors,[],"sem erros JS de layout");
  await page.screenshot({path:root+"evidencias-chat/loja-mobis-v2-"+width+"-SIMULADO.png",fullPage:width===390});
  await page.locator("#ms-buscar").fill("D4CB");
  const respostaBusca=page.waitForResponse(resp=>resp.url().includes("/loja-publica") && (resp.request().postData()||"").includes('"q":"D4CB"'));
  await page.locator(".ms-pesquisa button[type=\"submit\"]").click();
  await respostaBusca;
  assert.ok(requests.some(x=>x.q==="D4CB"&&x.slug==="mobis"),"busca conecta à API da loja");
  assert.equal(await page.getByRole("heading",{name:"Indexar e enriquecer"}).count(),0,"não expor painel privado");
  for(const [nome,id] of [["Catálogo","m2-catalogo"],["Buscar por veículo","ms-aplicacoes"],["Peças por sistema","ms-departamentos"]]){
   const link=page.getByRole("link",{name:nome,exact:true});
   assert.equal(await link.getAttribute("href"),"#/loja/mobis","abrir em outra aba também mantém a loja");
   await link.click();
   assert.equal(new URL(page.url()).hash,"#/loja/mobis","rodapé não pode sair da vitrine");
   await page.waitForFunction(id=>{const y=document.getElementById(id)?.getBoundingClientRect().top;return y!==undefined&&y>=-1&&y<innerHeight;},id,{timeout:8000}).catch(async e=>{throw new Error('rolagem falhou para '+nome+' ('+id+') top='+await page.evaluate(i=>document.getElementById(i)?.getBoundingClientRect().top,id)+' w='+width)});
   assert.equal(await page.locator('[data-mobis-layout="aprovado-v2"]').count(),1);
    assert.equal(await page.locator('[data-mobis-site="v3"]').count(),1,"layout completo V3 carregado");
  }
  await context.close();
  console.log("MOBIS NOVO LAYOUT "+width+"px OK: rota pública, filtros, não publicado, responsivo");
 }

 // Modelo 04: versão publicada sintética, sem alterar o ponteiro real da loja.
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block"});
  const page=await context.newPage(),errors=[],requests=[];
  page.on("pageerror",err=>errors.push(err.message));
  const fixture={...payload,layout:{blocos:["banner","taxonomia","catalogo","montadoras","empresa"],intervalo_segundos:6},logos_montadoras:{Hyundai:"https://logos-teste.invalid/hyundai.png",Kia:"https://logos-teste.invalid/kia.png"}};
  await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.hostname==="127.0.0.1")return route.continue();
   // Pixel sintético apenas para verificar vínculo e carregamento; não é marca real.
   if(url.hostname==="logos-teste.invalid")return route.fulfill({status:200,contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==","base64")});
   if(url.hostname.endsWith("supabase.co")&&url.pathname.endsWith("/functions/v1/loja-publica")){
    requests.push(JSON.parse(req.postData()||"{}"));
    return route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify(fixture)});
   }
   return route.abort();
  });
  await page.goto(base+"/#/loja/mobis");
  const hmi=page.locator('[data-mobis-modelo="hmi"]');
  await hmi.waitFor();
  assert.equal(await hmi.locator(".ms-logo img").count(),1);
  assert.match(await hmi.locator(".ms-logo img").getAttribute("src"),/mobis-mstyle-v3-sem-slogan/);
  assert.equal(await hmi.locator(".ma-hmi-console").count(),1);
  assert.equal(await hmi.locator(".ms-cabecalho .ms-pesquisa").count(),1);
  assert.equal(await hmi.locator(".ms-pesquisa").count(),1);
  assert.equal(await hmi.locator(".ms-encontrar form").count(),1);
  assert.equal(await hmi.locator(".ma-hmi-categorias .ms-departamentos-lista button").count(),7);
  assert.equal(await hmi.locator(".ms-departamentos-lista").count(),1);
  const marca=hmi.locator(".gcv3 .ma-logo-montadora");
  await hmi.locator(".gcv3-paginacao .gcv3-ponto").nth(0).click();
  assert.equal(await marca.getAttribute("data-montadora-nome"),"Hyundai");
  assert.equal(await marca.locator("img").getAttribute("src"),fixture.logos_montadoras.Hyundai);
  await hmi.locator(".gcv3-paginacao .gcv3-ponto").nth(1).click();
  assert.equal(await marca.getAttribute("data-montadora-nome"),"Kia");
  assert.equal(await marca.locator("img").getAttribute("src"),fixture.logos_montadoras.Kia);
  await hmi.locator(".gcv3-paginacao .gcv3-ponto").nth(2).click();
  assert.equal(await marca.getAttribute("data-montadora-nome"),"Mitsubishi");
  assert.equal(await marca.locator("img").count(),0,"sem logo aprovado, não inventar imagem");
  assert.equal(await marca.innerText(),"Mitsubishi");
  assert.equal(await hmi.locator(".m2-modulo-veiculos .ma-logo-montadora img").count(),2);
  const grupos=hmi.locator(".ma-grupos-montadoras");
  assert.equal(await grupos.locator("[data-ma-grupo]").count(),7);
  assert.equal(await grupos.locator('[data-ma-grupo="utilitarios-diesel"]').getAttribute("aria-pressed"),"true");
  assert.equal(await grupos.locator("#ma-grupos-marcas .ma-logo-montadora").count(),17);
  assert.equal(await grupos.locator("#ma-grupos-marcas .ma-logo-montadora img").count(),2);
  const placas=grupos.locator("#ma-grupos-marcas .ma-logo-montadora");
  assert.equal(await placas.filter({has:page.locator("img")}).count(),2);
  assert.equal(await grupos.locator('[data-midia-estado="nome-textual"]').count(),15);
  assert.equal(await grupos.locator('[data-midia-estado="aprovada"]').count(),2);
  const medida=await placas.first().boundingBox();
  assert.ok(medida&&medida.height>=36&&medida.width>medida.height,"pílula horizontal");
  assert.equal(await placas.first().locator("img").evaluate(el=>getComputedStyle(el).objectFit),"contain");
  assert.equal(await placas.first().locator("img").evaluate(el=>getComputedStyle(el).filter),"none");

  await grupos.locator('[data-ma-grupo="eletrificados-novas-marcas"]').click();
  assert.equal(await grupos.locator('[data-ma-grupo="eletrificados-novas-marcas"]').getAttribute("aria-pressed"),"true");
  assert.equal(await grupos.locator("#ma-grupos-marcas .ma-logo-montadora").count(),14);
  assert.equal(await grupos.locator("#ma-grupos-marcas .ma-logo-montadora img").count(),0,"sem logotipo aprovado não inventar imagem");
  assert.equal(await grupos.locator("#ma-grupos-marcas").getByText("BYD",{exact:true}).count(),1);
  await grupos.locator('[data-ma-grupo="utilitarios-diesel"]').click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"grupos nacionais sem overflow");

  await hmi.locator(".gcv3-paginacao .gcv3-ponto").nth(0).click();

  const hero=await hmi.locator(".ma-hmi-console > [data-bloco='banner']").boundingBox();
  const busca=await hmi.locator(".ma-hmi-buscas").boundingBox();
  assert.ok(hero&&busca);
  if(width===1280)assert.ok(busca.x>=hero.x+hero.width-1,"desktop lado a lado");
  else assert.ok(busca.y>=hero.y+hero.height-1,"mobile empilhado");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"HMI sem overflow "+width);
  await page.screenshot({path:root+"evidencias-chat/loja-mobis-hmi-"+width+"-SIMULADO.png",fullPage:width===390});
  await hmi.locator(".ms-codigo-exato input[type=checkbox]").check();
  await hmi.locator("#ms-buscar").fill("CI000120");
  const response=page.waitForResponse(r=>r.url().endsWith("/loja-publica")&&(r.request().postData()||"").includes('"referencia_exata":true')&&(r.request().postData()||"").includes('"q":"CI000120"'));
  await hmi.locator(".ms-pesquisa button[type=submit]").click();await response;
  assert.ok(requests.some(r=>r.q==="CI000120"&&r.referencia_exata===true));
  assert.equal(await hmi.getByRole("heading",{name:"Indexar e enriquecer"}).count(),0);
  assert.deepEqual(errors,[]);
  await context.close();
 }
 // O bug do PR #318 ocorre na raiz do domínio, sem hash. Servimos o mesmo
 // frontend local sob hosts simulados; nenhum DNS ou serviço real é alterado.
 for(const host of ["mobisautopecas.com.br","www.mobisautopecas.com.br"]){
  for(const width of [360,390,412,1280]){
   const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block"});
   const page=await context.newPage(),errors=[],requests=[];
   page.on("pageerror",err=>errors.push(err.message));
   const fixture={...payload,veiculos:[{modelo:"HR",motor:"D4CB",de:2013,ate:2022},{modelo:"Bongo",motor:"D4BH",de:2006,ate:2011}],
    categorias:[{nome:"Motor",slug:"motor",total:1}],categorias_cascata:[{nome:"Sistema de motor",slug:"sistema-motor",total:0,filhos:[{nome:"Motor",slug:"motor",total:1,filhos:[]}]}],total:1,
    produtos:[{sku:"TESTE-SINTETICO",nome:"Peça sintética para teste",preco:null,marca:null,descricao:null,imagem:null,whatsapp:"https://wa.me/5562991654515?text=TESTE-SINTETICO",em_estoque:null,atualizado_em:null}]};
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.hostname===host){
     const response=await fetch(base+url.pathname+url.search);
     return route.fulfill({status:response.status,contentType:response.headers.get("content-type")??"text/plain",body:Buffer.from(await response.arrayBuffer())});
    }
    if(url.hostname.endsWith("supabase.co")&&url.pathname.endsWith("/functions/v1/loja-publica")){
     requests.push(JSON.parse(req.postData()||"{}"));
     return route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify(fixture)});
    }
    return route.abort();
   });
   await page.goto("https://"+host+"/");
   await page.locator(".m2-produto h3").getByText("Peça sintética para teste").waitFor();
   assert.equal(await page.locator('[data-mobis-layout="aprovado-v2"]').count(),1);
    assert.equal(await page.locator('[data-mobis-site="v3"]').count(),1,"layout completo V3 carregado");
   assert.equal(await page.locator(".v-hero").count(),0);
   const cascata=page.locator(".ma-comercial-subcategorias");
   await cascata.getByText("Sistema de motor",{exact:true}).click();
   const filho=cascata.getByRole("button",{name:"Motor (1)",exact:true});
   assert.equal(await filho.isVisible(),true,"subcategoria real expansível");
   const respostaCategoria=page.waitForResponse(r=>r.url().endsWith("/loja-publica")&&(r.request().postData()||"").includes('"categoria":"motor"'));
   await filho.click();await respostaCategoria;
    const gaveta=page.locator(".ma-gaveta-veiculo");
    if(!(await gaveta.evaluate(el=>el.open)))await gaveta.locator("summary").click();
   await page.getByLabel("Sistema / categoria",{exact:true}).waitFor();
   assert.equal(await page.getByLabel("Sistema / categoria",{exact:true}).inputValue(),"motor");
   await page.getByLabel("Montadora",{exact:true}).selectOption("Hyundai");
   await page.getByLabel("Veículo / modelo",{exact:true}).selectOption("HR");
   await page.getByLabel("Motor / versão",{exact:true}).selectOption("D4CB");
   assert.equal(await page.getByLabel("Motor / versão",{exact:true}).locator("option").filter({hasText:"D4BH"}).count(),0,"motores respeitam modelo");
   await page.getByLabel("Ano / geração",{exact:true}).fill("2019");
   await page.getByLabel("Sistema / categoria",{exact:true}).selectOption("motor");
   const resposta=page.waitForResponse(r=>r.url().endsWith("/loja-publica")&&(r.request().postData()||"").includes('"motor":"D4CB"'));
   await page.getByRole("button",{name:"Aplicar filtros",exact:true}).click();await resposta;
   assert.ok(requests.some(x=>x.slug==="mobis"&&x.modelo==="HR"&&x.motor==="D4CB"&&x.ano===2019&&x.categoria==="motor"));
   assert.equal(await page.locator("#m2-lista").count(),0,"não reintroduzir bloco de lista antigo");
   assert.equal(await page.getByRole("button",{name:"Adicionar à lista +",exact:true}).count(),0,"não duplicar fluxo da lista no produto");
   const link=page.locator(".m2-produto").getByRole("link",{name:"Consultar no WhatsApp",exact:false});
   assert.match(await link.getAttribute("href"),/TESTE-SINTETICO/,"atendimento direto no produto preservado");
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"sem overflow no domínio "+width);
   assert.deepEqual(errors,[]);
   await context.close();
   console.log("DOMÍNIO SIMULADO "+host+" "+width+"px OK: layout, catálogo, cascata e consulta");
  }
 }

 // Galeria compartilhada: apenas fotos sintéticas liberadas no fixture de cada rota.
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block"});
  const page=await context.newPage();
  const fotos=["https://fotos-teste.invalid/peca-frente.png","https://fotos-teste.invalid/peca-lado.png"];
  const sku="TESTE-GALERIA";
  const produto={sku,nome:"Peça sintética de galeria",marca:null,descricao:null,preco:null,imagem:fotos[0],whatsapp:null};
  await page.route("**/*",async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==="127.0.0.1")return route.continue();
   if(url.hostname==="fotos-teste.invalid")return route.fulfill({status:200,contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==","base64")});
   if(url.hostname.endsWith("supabase.co")&&url.pathname.endsWith("/functions/v1/loja-publica")){
    const req=JSON.parse(route.request().postData()||"{}");
    const body=req.aplicacao_slug?{...payload,pagina_aplicacao:{slug:req.aplicacao_slug,titulo:"Aplicação sintética",descricao:"Teste",modelo:"HR",status:"aprovado",indexavel:true,sku_pai:sku,fotos,preco:null,estoque:null,whatsapp:null}}:{...payload,produtos:[produto],ficha:{veiculos:[],fotos:[...fotos,fotos[0]]}};
    return route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify(body)});
   }
   return route.abort();
  });
  for(const hash of ["#/p/mobis/"+sku,"#/a/teste-galeria"]){
   await page.goto(base+"/"+hash);
   const galeria=page.locator(".ma-galeria");await galeria.waitFor();
   assert.equal(await galeria.locator(".ma-galeria-miniaturas button").count(),2,"sem duplicar fotografia principal");
   assert.equal(await galeria.locator(".ma-galeria-principal img").getAttribute("src"),fotos[0]);
   await galeria.getByRole("button",{name:"Selecionar foto 2",exact:true}).click();
   assert.equal(await galeria.locator(".ma-galeria-principal img").getAttribute("src"),fotos[1]);
   assert.equal(await galeria.getByRole("button",{name:"Selecionar foto 2",exact:true}).getAttribute("aria-pressed"),"true");
   await galeria.getByRole("button",{name:"Foto anterior",exact:true}).click();
   assert.equal(await galeria.locator(".ma-galeria-principal img").getAttribute("src"),fotos[0]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"ficha sem overflow "+width);
  }
  await context.close();
 }
} finally {await browser?.close();server.kill("SIGTERM");}
