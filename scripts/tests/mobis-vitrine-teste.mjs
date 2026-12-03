// Regressão da interface com respostas SIMULADAS. Não homologa Bling/Supabase ou HTTPS.
import { createRequire } from "node:module";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve, extname } from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(root + "painel/package.json");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
let base = process.env.MOBIS_TEST_BASE;
let server;
if (!base) {
  const publicRoot = resolve(root, "painel/dist");
  server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const file = resolve(publicRoot, "." + (pathname === "/" ? "/index.html" : pathname));
      if (!file.startsWith(publicRoot + (process.platform === "win32" ? "\\" : "/"))) return res.writeHead(403).end();
      const body = await readFile(file);
      res.writeHead(200, {"content-type": ({".html":"text/html", ".js":"application/javascript", ".css":"text/css", ".svg":"image/svg+xml", ".webp":"image/webp", ".woff2":"font/woff2", ".json":"application/json"})[extname(file)] || "application/octet-stream"}).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}/`;
}
const dir = process.env.MOBIS_EVIDENCIAS_DIR || root + "evidencias-vitrine-teste/";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_EXECUTABLE || undefined, args:["--no-sandbox"]});
const resultados = [];
async function abrir(flags, width = 1280, erro = false, cenarioFlash = false, falhaTransitoria = false) {
  const context = await browser.newContext({viewport:{width,height:900}, hasTouch:width<=600, serviceWorkers:"block", reducedMotion:"reduce"});
  const page = await context.newPage(), consultas = [], erros = [];
  page.on("pageerror", e => erros.push(e.message));
  await page.route("**/*.supabase.co/**", async route => {
    if (!route.request().url().endsWith("/functions/v1/loja-publica")) return route.abort();
    const headers = {"access-control-allow-origin":"*", "access-control-allow-methods":"POST, OPTIONS", "access-control-allow-headers":"apikey, content-type, authorization, x-client-info"};
    if (route.request().method() === "OPTIONS") return route.fulfill({status:204,headers});
    const pedido = route.request().postDataJSON();
    consultas.push(pedido);
    if (erro || (falhaTransitoria && consultas.length===1)) return route.fulfill({status:503, headers, contentType:"application/json", body:'{"erro":"simulado"}'});
    // As rotas por veículo só respondem quando há aprovação e página indexável na API.
    if(pedido.aplicacao_slug){
      const aplicacoes={
        "hyundai-hr-motor-d4cb":{modelo:"Hyundai HR",titulo:"Motor parcial 2.5 D4CB para Hyundai HR"},
        "kia-bongo-motor-d4cb":{modelo:"Kia Bongo K2500",titulo:"Motor parcial 2.5 D4CB para Kia Bongo"}
      };
      const app=cenarioFlash?aplicacoes[pedido.aplicacao_slug]:null;
      if(!app)return route.fulfill({status:404,headers,contentType:"application/json",body:'{"erro":"Aplicação não publicada"}'});
      return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({
        loja:{nome:"Mobis Autopeças",slug:"mobis",ambiente:"teste",whatsapp:"5562991654515"},
        pagina_aplicacao:{
          slug:pedido.aplicacao_slug,titulo:app.titulo,descricao:"Ficha de homologação simulada",modelo:app.modelo,
          motorizacao:"D4CB 2.5 16V Euro V",ano_inicial:2013,ano_final:null,status:"aprovado",indexavel:true,
          sku_pai:"CI003000",marca:"TRIM-GO",categoria:"Motor parcial",fotos:[],preco:null,estoque:null,whatsapp:null
        }
      })});
    }
    return route.fulfill({status:200, headers, contentType:"application/json", body:JSON.stringify({
      loja:{nome:"Mobis Autopeças",slug:"mobis",whatsapp:"5562991654515",...flags},
      layout:{blocos:flags.layoutOrdem??["banner","montadoras","taxonomia","catalogo","empresa"],intervalo_segundos:flags.layoutIntervalo??6},
      paleta:flags.paleta??null,
      marcas_publicas:flags.marcasSimuladas||flags.marcasReferencia||flags.visualSimulado?["MARCA-A","MARCA-B"]:[],
      produtos:flags.visualSimulado?["Cabeçote","Turbina","Bomba de óleo","Jogo de juntas","Filtro de óleo","Radiador"].map((nome,i)=>({sku:"VISUAL-TESTE-"+i,nome:"TESTE · "+nome,marca:i%2?"MARCA-B":"MARCA-A",preco:null,imagem:null,descricao:"Amostra de interface simulada",whatsapp:null,referencias_aprovadas:Array.from({length:12},(_,j)=>({tipo:"oem",valor:"REF-"+(j+1)}))})).filter(p=>!pedido.sku||p.sku===pedido.sku):flags.marcasSimuladas?(pedido.marca==="MARCA-B"
        ?Array.from({length:pedido.pagina===2?1:24},(_,i)=>({sku:"B-"+((pedido.pagina===2?24:0)+i),nome:"Peça B",marca:"MARCA-B",preco:null,imagem:null,whatsapp:null}))
        :[{sku:"A-0",nome:"Peça A",marca:"MARCA-A",preco:null,imagem:null,whatsapp:null}])
        :flags.previaSimulada
        ? [{sku:"CI003696",nome:"Motor parcial D4CB",marca:"TRIM-GO",preco:null,em_estoque:null,
            imagem:null,descricao:null,consulta_previa:true,whatsapp:"https://wa.me/5562991654515"}]
        : cenarioFlash && pedido.sku==="CI003000"
        ? [{sku:"CI003000",nome:"Motor parcial D4CB",marca:"TRIM-GO",preco:null,em_estoque:false,
            imagem:null,descricao:null,whatsapp:null}] : [],
      banners:cenarioFlash ? [{sku:"CI003000",nome:"Motor parcial D4CB",preco:null,chamada:"Motor HR / Bongo 2.5 16V",
        flash:true,imagem:"data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",whatsapp:null,fim:null},
         ...(flags.multiplosBanners?[{sku:"EXEMPLO-2",nome:"Peça de teste 2",preco:null,chamada:"Segunda campanha de teste",flash:true,imagem:null,whatsapp:null,fim:null}]:[])] : [],
      ficha:cenarioFlash && pedido.sku==="CI003000" ? {veiculos:[
        {modelo:"Hyundai HR",motor:"2.5 16V",de:2013,ate:2022,tipo:"caminhao"},
        {modelo:"Kia Bongo K2500",motor:"2.5 16V",de:2013,ate:2022,tipo:"caminhao"},
      ]} : null,
      paginas_aplicacao:cenarioFlash ? {CI003000:[
        {slug:"hyundai-hr-motor-d4cb",titulo:"Motor parcial 2.5 D4CB para Hyundai HR",modelo:"Hyundai HR",status:"aprovado",indexavel:true},
        {slug:"kia-bongo-motor-d4cb",titulo:"Motor parcial 2.5 D4CB para Kia Bongo",modelo:"Kia Bongo K2500",status:"aprovado",indexavel:true},
        {slug:"pendente-nao-publicado",titulo:"Aplicação em estudo",modelo:"Outro",status:"a_confirmar"}]} : flags.previaSimulada ? {CI003696:[{slug:"legada-sem-prova",titulo:"Aplicação legada",modelo:"Hyundai HR",status:"aprovado",indexavel:false}]} : {},
      veiculos:[{modelo:"Hyundai HR",motor:"2.5 16V",de:2013,ate:2022},{modelo:"Kia Bongo K2500",motor:"2.5 16V",de:2013,ate:2022}],
      categorias:flags.categoriaSimulada ? [{nome:"Motor",slug:"motor",total:1}] : [], total:flags.visualSimulado?6:flags.marcasSimuladas?(pedido.marca==="MARCA-B"?25:26):flags.previaSimulada?1:0, pagina:pedido.pagina??1, por_pagina:24
    })});
  });
  await page.goto(base + "#/loja/mobis");
  if(flags.previaSimulada||flags.marcasSimuladas||flags.visualSimulado) await page.locator(".m2-produto").first().waitFor();
  else if(erro) await page.locator(".m2-catalogo").getByText("Não foi possível carregar o catálogo.", {exact:true}).waitFor();
  else await page.locator(".m2-catalogo-discreto").getByText(/Itens em organização por aplicação aprovada/).waitFor();
  const gaveta=page.locator(".ma-gaveta-veiculo");
  if(await gaveta.count() && !(await gaveta.evaluate(el=>el.open)))await gaveta.locator("summary").click();
  return {context,page,consultas,erros};
}
async function consultar(page, acao, criterio) {
  const resposta = page.waitForResponse(r => r.url().endsWith("/functions/v1/loja-publica") && r.request().method() === "POST" && criterio(r.request().postDataJSON()));
  await acao();
  await resposta;
  await page.locator(".m2-catalogo-discreto").waitFor();
}
async function verificarIdentidadeMA(page,modelo){
  const raiz=page.locator(".mobis-v2.m4[data-mobis-site=\"v3\"]");
  await raiz.waitFor();
  assert.equal(await raiz.count(),1,"uma única raiz da vitrine atual");
  assert.equal(await page.locator('a[href*="conecta.html"]').count(),0,"sem link administrativo na loja");
  assert.equal(await page.locator(".ms-cabecalho").getByText("MA DISPLAY",{exact:false}).count(),0,"sem identidade interna no cabeçalho");
  assert.equal(await page.locator(".ms-cabecalho .ms-pesquisa").count(),1,"busca única no cabeçalho");
  assert.equal(await raiz.getAttribute("data-mobis-modelo"),modelo,"arranjo autorizado preservado");
  assert.match(await raiz.evaluate(el=>getComputedStyle(el).getPropertyValue("--ma-film-brush").trim()),/repeating-linear-gradient/,"película MA Display aplicada à raiz");
  assert.match(await raiz.locator(".ms-logo img").getAttribute("src")||"",/mobis-logo-oficial-2027/,"logo oficial preservado");
  assert.equal(await page.locator("[data-acesso-layout], [data-conecta-layout], [data-nano-layout]").count(),0,"vitrine não monta interface privada");
}
try {
  for (const width of [360,390,412,720,1280]) {
    const {context,page,consultas,erros} = await abrir({ambiente:"teste",venda_habilitada:false}, width);
    await verificarIdentidadeMA(page,"tecnico");
    assert.equal(await page.locator("#m2-produto-teste").count(),0,"a página comercial não mostra produto fictício");
    assert.equal(await page.locator(".m2-produto").count(),0,"um catálogo vazio não inventa itens");
    assert.equal(await page.locator(".m4-banner-campanha").count(),0,"sem campanha publicada não existe banner de oferta fictício");
    assert.equal(await page.locator(".m4-montadora-item,.m4-taxonomia-item,.ms-linha,.ms-abertura,.ms-consulta-rodape").count(),0,
      "sem grades, hero ou faixa duplicadas");
    assert.equal(await page.locator(".ms-pesquisa").count(),1,"uma única busca textual");
    assert.equal(await page.locator(".ms-encontrar form").count(),1,"um único formulário de aplicação");
    await page.getByLabel("Montadora",{exact:true}).selectOption("Iveco");
    assert.equal(await page.getByLabel("Montadora",{exact:true}).inputValue(),"Iveco","uma consulta contextual pode começar por montadora");
    assert.equal(consultas.length,1,"a escolha do seletor não consulta nem grava produto");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"sem overflow");
    // OP-03: não basta não haver overflow; verificar a cor efetivamente pintada.
    if(await page.locator(".mobis-v2.m4").getAttribute("data-mobis-modelo")==="tecnico"){
      const cores=await page.evaluate(()=>{
        const ler=seletor=>{const el=document.querySelector(seletor);if(!el)return null;const s=getComputedStyle(el);return {cor:s.color,pintura:s.webkitTextFillColor,fundo:s.backgroundColor};};
        return {titulo:ler(".gcv3-titulo-link"),especialidade:ler(".ms-especialidade strong"),contato:ler(".ms-acoes a>small"),codigo:ler(".ms-codigo-exato")};
      });
      for(const k of ["titulo","especialidade","contato"]){
        if(k==="contato"&&!cores[k])continue;
        const esperada=k==="titulo"?"rgb(255, 255, 255)":"rgb(245, 247, 249)";
        assert.equal(cores[k]?.cor,esperada,"contraste HMI: "+k+" / "+width);
        assert.equal(cores[k]?.pintura,esperada,"pintura real HMI: "+k+" / "+width);
      }
      assert.equal(cores.codigo?.cor,"rgb(245, 247, 249)","busca exata legível");
      assert.equal(cores.codigo?.fundo,"rgb(25, 33, 42)","fundo grafite da busca exata");
    }
    assert.equal(await page.locator(".m2-aviso-teste").count(),0,"aviso de ambiente de teste removido da vitrine (pedido do dono)");
    assert.equal(await page.getByText("Prévia da loja", {exact:false}).count(),0,"legenda de prévia removida do carrossel (pedido do dono)");
    assert.deepEqual(erros,[]);
    if (width===1280 || width===390 || width===412) {
      await page.locator(".ms-aplicacoes").screenshot({path:dir+`filtros-UNICO-SIMULADO-${width}.png`});
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:dir+`inicio-SIMULADO-${width}.png`});
    }
    resultados.push({width,amostra:false,blocosDuplicados:0,formularioUnico:1,produtosPublicados:0,erros});
    await context.close();
  }
  {
    // A ordem da homepage é definida pelo ponteiro publicado (simulado),
    // não pelo JSX fixo ou por uma prévia não aprovada do lojista.
    const {context,page,erros}=await abrir({ambiente:"teste",venda_habilitada:false,
      layoutOrdem:["catalogo","banner","montadoras","taxonomia","empresa"]},390);
    const ordem=await page.locator("main .m2-bloco-modular").evaluateAll(els=>
      els.map(el=>el.getAttribute("data-modulo")));
    assert.deepEqual(ordem,["catalogo","banner","montadoras","taxonomia","empresa"],
      "todos os cinco módulos reais respeitam a ordem aprovada/publicada pelo lojista");
    assert.equal(await page.locator("main #ms-aplicacoes").count(),1,
      "o seletor de veículo deve existir uma única vez, mesmo com os módulos reordenados");
    assert.equal(await page.locator(".mobis-v2.m4").getAttribute("data-mobis-modelo"),"tecnico",
      "ordens manuais mantêm o visual técnico sem criar identidade por ordem desconhecida");
    assert.deepEqual(erros,[],"sem exceções JS ao montar a ordem personalizada");
    await context.close();
  }
  {
    // O usuário pode aplicar futuramente cada modelo no Conecta.IA sem publicar SKU,
    // imagens ou compatibilidades. A API simulada representa APENAS versão publicada.
    for (const [modelo,blocos] of [
      ["oficial",["banner","taxonomia","montadoras","catalogo","empresa"]],
      ["tecnico",["banner","montadoras","taxonomia","catalogo","empresa"]],
      ["impacto",["banner","catalogo","montadoras","taxonomia","empresa"]],
      ["hmi",["banner","taxonomia","catalogo","montadoras","empresa"]],
    ]) {
      for(const width of [390,1280]){
        const {context,page,erros,consultas}=await abrir({ambiente:"teste",venda_habilitada:false,layoutOrdem:blocos,marcasReferencia:true},width);
        await verificarIdentidadeMA(page,modelo);
        const real=await page.locator("main .m2-bloco-modular").evaluateAll(els=>els.map(el=>el.getAttribute("data-modulo")));
        const ordem=modelo==="tecnico"?["banner","taxonomia","montadoras","catalogo","empresa"]:modelo==="oficial"?["taxonomia","montadoras","banner","catalogo","empresa"]:modelo==="hmi"?["montadoras","taxonomia","catalogo","banner","empresa"]:["taxonomia","montadoras","catalogo","banner","empresa"];
        assert.deepEqual(real,ordem,"composição do preset "+modelo);
        assert.equal(await page.locator(".ms-departamentos-lista button").count(),9);
        assert.equal(await page.locator(".ms-encontrar form").count(),1);
        assert.equal(await page.locator(".ma-showroom-marcas").count(),1);
        assert.equal(await page.locator(".m2-produto").count(),0,"sem produto inventado");
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
        if(modelo==="oficial"||modelo==="tecnico"){
          const cores=await page.locator(".gcv3-titulo-link").evaluate(e=>({cor:getComputedStyle(e).color,pintura:getComputedStyle(e).webkitTextFillColor}));
          const cor=modelo==="oficial"?"rgb(31, 35, 39)":"rgb(255, 255, 255)";
          assert.deepEqual(cores,{cor,pintura:cor},"título legível");
          if(modelo==="tecnico"){
            const painel=await page.locator(".gcv3-painel").boundingBox();
            assert.ok(painel.height<=310,"banner compacto: "+painel.height);
          }
        }else{
          assert.equal(await page.locator(".ma-preset-campanhas").evaluate(e=>e.open),false,"catálogo antes de campanhas");
        }
        if(modelo!=="tecnico"){
          const lateral=await page.locator(".ma-preset-lateral").boundingBox(), centro=await page.locator(".ma-preset-centro").boundingBox();
          assert.ok(width===1280?lateral.x+lateral.width<=centro.x+1:centro.y+centro.height<=lateral.y+1,"hierarquia responsiva");
          assert.equal(await page.locator(".ma-arvore-veiculos").count(),modelo==="impacto"?1:0);
        }
        await page.evaluate(async()=>{await document.fonts.ready;for(const i of document.images){i.loading="eager";try{await i.decode()}catch{}}});
        const imagens=await page.locator(".ms-dep-icone img").evaluateAll(els=>els.map(i=>i.naturalWidth>0));
        assert.equal(imagens.length,9,"nove ícones 3D originais");assert.ok(imagens.every(Boolean));
        if(width===390){
          for(const nome of ["Arrefecimento","Lubrificantes"]){
            const rotulo=page.locator(".ms-departamentos-lista button").getByText(nome,{exact:true});
            const medida=await rotulo.evaluate(el=>{
              const range=document.createRange();range.selectNodeContents(el);
              const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
              const botao=el.closest("button").getBoundingClientRect();
              return {linhas:new Set(rects.map(r=>Math.round(r.top))).size,
                contido:rects.every(r=>r.left>=botao.left-1&&r.right<=botao.right+1)};
            });
            assert.ok(medida.linhas===1&&medida.contido,modelo+" "+nome+" integral: "+JSON.stringify(medida));
          }
        }
        const gaveta=page.locator(".ma-gaveta-veiculo");
        if(await gaveta.evaluate(e=>e.open))await gaveta.locator("summary").click();
        await page.evaluate(()=>scrollTo(0,0));
        await page.screenshot({path:dir+"modelo-"+modelo+"-"+width+"-SIMULADO.png",fullPage:true});
        await consultar(page,()=>page.getByRole("button",{name:"MARCA-B",exact:true}).click(),q=>q.marca==="MARCA-B"&&q.pagina===1);
        assert.ok(consultas.some(q=>q.marca==="MARCA-B"),"filtro chega ao servidor");
        await page.reload();
        await page.locator(".m2-catalogo-discreto").getByText(/Itens em organização por aplicação aprovada/).waitFor();
        await verificarIdentidadeMA(page,modelo);
        assert.deepEqual(erros,[]);
        await context.close();
        const visual=await abrir({ambiente:"teste",venda_habilitada:false,layoutOrdem:blocos,visualSimulado:true},width);
        await visual.page.locator(".m2-produto").nth(5).waitFor();
        assert.equal(await visual.page.locator(".m2-produto").count(),6);
        const painel=visual.page.locator(".ma-gaveta-veiculo");
        if(modelo==="tecnico"&&await painel.evaluate(e=>e.open))await painel.locator("summary").click();
        await visual.page.evaluate(async()=>{await document.fonts.ready;for(const i of document.images){i.loading="eager";try{await i.decode()}catch{}};scrollTo(0,0)});
        const semFotos=await visual.page.locator(".m2-foto-produto:has(.m2-sem-foto-real)").evaluateAll(els=>els.map(e=>{
          const quadro=e.getBoundingClientRect(),aviso=e.querySelector(".m2-sem-foto-real").getBoundingClientRect();
          return {altura:quadro.height,contido:aviso.top>=quadro.top-1&&aviso.bottom<=quadro.bottom+1,branco:getComputedStyle(e).backgroundColor};
        }));
        assert.equal(semFotos.length,6);
        assert.ok(semFotos.every(m=>m.altura<=125&&m.contido&&m.branco==="rgb(255, 255, 255)"),"reserva de foto compacta "+modelo+" "+width+": "+JSON.stringify(semFotos));
        assert.equal(await visual.page.locator(".ma-ref-mais").count(),6);
        assert.equal(await visual.page.locator(".m2-produto .m2-ref-aprovadas").evaluateAll(els=>els.every(e=>!["auto","scroll"].includes(getComputedStyle(e).overflowY))),true,"referências sem rolagem interna");
        assert.ok(await visual.page.locator(".m2-produto").evaluateAll(els=>els.every(e=>e.offsetHeight<=500)),"cards compactos");
        for(const id of ["sistema.motor","sistema.arrefecimento","sistema.transmissao","sistema.filtros","sistema.lubrificantes"]){
          const img=visual.page.locator('.ms-dep-icone [data-ma-icone="'+id+'"] img');
          assert.equal(await img.count(),1);
          assert.match(await img.evaluate(e=>getComputedStyle(e).clipPath),/^polygon\(/,"recorte externo "+id);
        }
        if(width===390){
          await visual.page.locator(".m2-produto").first().evaluate(e=>e.scrollIntoView({block:"start"}));
          const alvo=await visual.page.locator(".m2-produto").first().boundingBox();
          const x=Math.round(alvo.x+alvo.width/2), y=Math.min(700,Math.round(alvo.y+alvo.height-10));
          const antes=await visual.page.evaluate(()=>scrollY);
          const cdp=await visual.context.newCDPSession(visual.page);
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
          for(let i=1;i<=9;i++){await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y-i*24}]});await visual.page.waitForTimeout(20);}
          await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          await visual.page.waitForFunction(n=>scrollY>n+40,antes);
          await cdp.detach();
        }
        const medidas=await visual.page.locator(".m2-produto").evaluateAll(els=>els.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y})));
        assert.ok(medidas[1].x>medidas[0].x&&Math.abs(medidas[1].y-medidas[0].y)<=1,"grade de produtos responsiva");
        await visual.page.screenshot({path:dir+"modelo-"+modelo+"-"+width+"-CATALOGO-SIMULADO.png",fullPage:true});
        const urlAntes=visual.page.url(),abasAntes=visual.context.pages().length;
        await visual.page.locator(".ma-ficha-abrir").first().click();
        await visual.page.locator(".ma-ficha-retratil h3").waitFor();
        assert.equal(visual.page.url(),urlAntes);assert.equal(visual.context.pages().length,abasAntes);
        const tamanhoFicha=await visual.page.locator(".ma-ficha-retratil").boundingBox();
        assert.ok(tamanhoFicha.width>=width*(width===390?.99:.60)-1,"ficha ampliada");
        assert.ok(await visual.page.locator(".ma-ficha-sem-foto").evaluate(e=>e.offsetHeight<=125),"ficha sem foto compacta");
        assert.equal(await visual.page.locator(".ma-ficha-informacoes section").first().locator("li").count(),12,"referências completas na ficha");
        await visual.page.screenshot({path:dir+"modelo-"+modelo+"-"+width+"-FICHA-SIMULADA.png"});
        await visual.page.getByRole("button",{name:"Fechar ficha",exact:true}).click();
        assert.deepEqual(visual.erros,[]);
        await visual.context.close();
      }
    }
  }
  {
    const cores={cor_fundo:"#f6f7f8",cor_superficie:"#ffffff",cor_texto:"#252a31",
      cor_botao:"#444c54",cor_acento:"#8d3c35"};
    const {context,page,erros}=await abrir({ambiente:"teste",venda_habilitada:false,paleta:cores},390);
    const root=page.locator(".mobis-v2.m4");
    assert.equal(await root.getAttribute("data-paleta-publicada"),"sim",
      "somente paleta publicada pela API é aplicada à Mobis");
    assert.equal(await root.evaluate(el=>getComputedStyle(el).getPropertyValue("--mobis-botao").trim()),"#444c54");
    // Marca V3: gradiente vermelho no modelo Oficial; no Modelo 02 (técnico) o botão de busca é o vermelho sólido #e2181a.
    assert.ok(await page.locator(".ms-pesquisa button").first().evaluate(el=>{const s=getComputedStyle(el);return s.backgroundColor==="rgb(68, 76, 84)";}),
      "a busca respeita a paleta publicada");
    assert.equal(await page.locator(".ms-cabecalho").evaluate(el=>getComputedStyle(el).backgroundColor),
      "rgb(17, 22, 28)","identidade do cabeçalho V3 não altera o ponteiro da paleta antiga");
    assert.deepEqual(erros,[]);
    await context.close();
  }
  {
    const {context,page,erros}=await abrir({ambiente:"teste",venda_habilitada:false},390);
    assert.equal(await page.locator(".mobis-v2.m4").getAttribute("data-paleta-publicada"),"nao",
      "rascunho ou ausência de paleta não muda site");
    assert.equal(await page.locator(".ms-cabecalho").evaluate(el=>getComputedStyle(el).backgroundColor),
      "rgb(17, 22, 28)","na ausência de paleta, a marca institucional continua grafite");
    assert.deepEqual(erros,[]);
    await context.close();
  }
  {
    const padraoV3={cor_fundo:"#eaf2f6",cor_superficie:"#ffffff",cor_texto:"#1f2327",
      cor_botao:"#e2181a",cor_acento:"#e2181a"};
    const {context,page,erros}=await abrir({ambiente:"teste",venda_habilitada:false,paleta:padraoV3},390);
    const root=page.locator(".mobis-v2.m4");
    assert.equal(await root.getAttribute("data-mobis-v3-publicada"),"sim",
      "V3 só ativa com a paleta oficial entregue pela API");
    assert.equal(await page.locator(".ms-navegacao").evaluate(el=>getComputedStyle(el).backgroundColor),
      "rgb(25, 33, 42)","menu público sólido e limpo");
    assert.equal(await page.locator(".ms-cabecalho").evaluate(el=>getComputedStyle(el).backgroundColor),
      "rgb(17, 22, 28)","a busca do cabeçalho está na faixa de grafite da V3");
    assert.ok((await page.locator(".ms-logo img").getAttribute("src")||"").includes("mobis-logo-oficial-2027"),
      "logo horizontal usa variante V3 sem slogan");
    assert.deepEqual(erros,[]);
    await context.close();
  }
  for (const flags of [{ambiente:"producao",venda_habilitada:false},{ambiente:"teste",venda_habilitada:true},{ambiente:"teste"},{}]) {
    const {context,page} = await abrir(flags);
    assert.equal(await page.locator("#m2-produto-teste").count(),0,"sem autorização explícita de teste não há amostra");
    await context.close();
  }
  {
    const {context,page} = await abrir({ambiente:"teste",venda_habilitada:false},1280,true);
    assert.equal(await page.locator("#m2-produto-teste").count(),0,"falha de API não inventa catálogo");
    await context.close();
  }
  {
    const {context,page,consultas} = await abrir({ambiente:"teste",venda_habilitada:false,categoriaSimulada:true});
    await page.getByLabel("Ano / geração",{exact:true}).fill("2019");
    await consultar(page, () => page.getByRole("button",{name:"Aplicar filtros",exact:true}).click(), q => q.ano === 2019);
    assert.equal(await page.locator(".m2-catalogo-discreto").count(),1,"estado vazio tem identificador único");
    assert.match(await page.locator(".m2-busca-selecionada").textContent()||"",/2019/,"resumo dos filtros é distinto do estado vazio");
    await page.getByLabel("Montadora",{exact:true}).selectOption("Hyundai");
    await page.getByLabel("Veículo / modelo",{exact:true}).selectOption("Hyundai HR");
    await consultar(page, () => page.getByRole("button",{name:"Aplicar filtros",exact:true}).click(), q => q.modelo === "Hyundai HR");
    assert.equal(consultas.at(-1).modelo,"Hyundai HR");
    assert.equal(consultas.at(-1).ano,2019,"formulário único preserva os filtros em cascata");
    await page.getByLabel("Sistema / categoria",{exact:true}).selectOption("motor");
    await consultar(page, () => page.getByRole("button",{name:"Aplicar filtros",exact:true}).click(), q => q.categoria === "motor");
    assert.equal(consultas.at(-1).categoria,"motor");
    await consultar(page, () => page.getByRole("button",{name:"Limpar filtros",exact:true}).click(), q => !q.modelo && !q.motor && !q.ano && !q.categoria);
    assert.equal(await page.getByLabel("Ano / geração",{exact:true}).inputValue(),"","limpar filtros remove o ano");
    assert.equal(await page.locator(".m2-busca-selecionada").count(),0,"limpar filtros remove o resumo contextual");
    await page.getByRole("search",{name:"Buscar peça e referência"}).getByRole("searchbox").fill("bomba");
    await consultar(page, () => page.getByRole("search",{name:"Buscar peça e referência"}).getByRole("button",{name:"Pesquisar peças",exact:true}).click(), q => q.q === "bomba");
    assert.equal(consultas.at(-1).q,"bomba");
    await page.locator(".ms-codigo-exato input[type='checkbox']").check();
    await page.getByRole("search",{name:"Buscar peça e referência"}).getByRole("searchbox").fill("CI000120");
    await consultar(page, () => page.getByRole("search",{name:"Buscar peça e referência"}).getByRole("button",{name:"Pesquisar peças",exact:true}).click(), q => q.q === "CI000120" && q.referencia_exata === true);
    assert.equal(consultas.at(-1).referencia_exata,true,"modo de código exato envia o filtro correto");
    await context.close();
  }
  {
    const {context,page} = await abrir({ambiente:"teste",venda_habilitada:false});
    // Host público SIMULADO, servido apenas pelo build local: não chama a loja real.
    await context.route("https://www.mobisautopecas.com.br/**", async route => {
      const u = new URL(route.request().url());
      // Imagens ainda em voo quando o teste termina: se o contexto fechar, o erro é esperado.
      try {
        const response = await route.fetch({url:new URL(u.pathname + u.search,base).href});
        await route.fulfill({response});
      } catch (e) {
        if (!/closed/i.test(String(e?.message))) throw e;
      }
    });
    for (const hash of ["#/", "#/estudio", "#/catalogo-espelho"]) {
      await page.goto("https://www.mobisautopecas.com.br/conecta.html" + hash);
      await page.locator('[data-acesso-layout="aprovado-v2"]').waitFor();
      assert.equal(await page.locator('[data-conecta-layout="aprovado-v2"], [data-nano-layout="aprovado-v2"]').count(),0,"admin sem sessão não monta dados");
      assert.equal(await page.locator('[data-mobis-layout="aprovado-v2"]').count(),0,"entrada privada não redireciona para loja");
    }
    await page.goto("https://www.mobisautopecas.com.br/#/estudio");
    await page.locator('[data-mobis-layout="aprovado-v2"]').waitFor();
    assert.equal(await page.locator('[data-acesso-layout="aprovado-v2"]').count(),0,"raiz pública continua loja mesmo com hash administrativo");
    for (const hash of ["#/ma-display","#/loja/mobis/ma-display","#/studio-nano","#/nano-studio","#/estudio-nano-ia"]) {
      for(const origem of [base,"https://www.mobisautopecas.com.br/"]){
        await page.goto(origem+hash);
        await page.locator('[data-mobis-layout="aprovado-v2"]').waitFor();
        assert.equal(await page.getByText(/Conecta\.IA online|INTERFACE HM/).count(),0,"rota interna não expõe painel: "+hash);
        await verificarIdentidadeMA(page,"tecnico");
      }
    }
    await context.unrouteAll({behavior:"ignoreErrors"});
    await context.close();
    resultados.push({separacao:"raiz pública = loja; conecta.html exige sessão em início, Nano e catálogo"});
  }
  {
    const {context,page,erros} = await abrir({ambiente:"teste",venda_habilitada:false},390,false,true);
    assert.equal(await page.locator(".gcv3").count(),1,"um carrossel com banners individuais por veículo");
    assert.equal(await page.locator(".gcv3-paginacao .gcv3-ponto").count(),2,
      "campanha de um SKU físico com dois perfis aprovados gera exatamente dois banners");
    const hr="#/a/hyundai-hr-motor-d4cb",bongo="#/a/kia-bongo-motor-d4cb";
    assert.equal(await page.locator(".gcv3-midia").getAttribute("href"),hr,"banner HR abre sua aplicação");
    assert.equal(await page.locator(".gcv3-cta").getAttribute("href"),hr,"CTA HR abre sua aplicação");
    assert.equal(await page.locator(".gcv3-titulo-link").getAttribute("href"),hr,"título HR abre sua aplicação");
    assert.equal(await page.locator(".gcv3-mstyle-logo").count(),1,"banner segue logo M-STYLE");
    assert.equal(await page.locator('link[href*="fonts.googleapis.com"],link[href*="fonts.gstatic.com"]').count(),0,
      "fontes não dependem de serviços externos bloqueados");

    const heading = await page.locator(".gcv3-copy h1").evaluate(el=>{const cs=getComputedStyle(el);return {fontFamily:cs.fontFamily,fontWeight:cs.fontWeight,textTransform:cs.textTransform};});
    assert.match(heading.fontFamily,/Inter Variable/,"título usa fonte pesada local do M-STYLE sem CDN");
    assert.equal(heading.textTransform,"uppercase","título do banner em caixa alta");
    assert.ok(Number(heading.fontWeight)>=800,"título M-STYLE com peso pesado");
    const apoio = await page.locator(".gcv3-copy p").evaluate(el=>getComputedStyle(el).fontFamily);
    assert.match(apoio,/Montserrat/,"Montserrat é a tipografia secundária preferida");
    assert.match(apoio,/Inter Variable/,"texto de apoio possui fonte local de segurança");
    assert.match(await page.locator(".gcv3-cta").evaluate(el=>getComputedStyle(el).fontFamily),/Montserrat/,
      "CTA segue tipografia secundária Montserrat");

    assert.equal(await page.locator(".gcv3-preco").count(),0,"banners de aplicação não expõem preços");
    await page.locator(".gcv3-cta").click();
    await page.getByRole("heading",{name:/Hyundai HR/}).first().waitFor();
    assert.equal(new URL(page.url()).hash,hr,"banner HR navega ao perfil Hyundai HR");
    await page.goto(base+"#/loja/mobis");
    await page.locator(".gcv3-paginacao .gcv3-ponto").nth(1).click();
    assert.equal(await page.locator(".gcv3-cta").getAttribute("href"),bongo,"banner Kia aponta à página Kia");
    assert.equal(await page.locator(".gcv3-midia").getAttribute("href"),bongo,"foto Kia aponta à página Kia");
    await page.locator(".gcv3-cta").click();
    await page.getByRole("heading",{name:/Kia Bongo/}).first().waitFor();
    assert.equal(new URL(page.url()).hash,bongo,"banner Kia navega ao perfil Kia Bongo");
    assert.equal(await page.locator('a[href*="pendente-nao-publicado"]').count(),0,"perfil pendente nunca vira banner");
    assert.deepEqual(erros,[]);
    resultados.push({banners:"2 perfis aprovados: HR e Bongo com páginas independentes e mesmo SKU"});
    await context.close();
  }
  {
    const {context,page,erros}=await abrir({ambiente:"teste",venda_habilitada:false,multiplosBanners:true},390,false,true);
    assert.equal(await page.getByRole("button",{name:"Próximo destaque"}).count(),1);
    assert.equal(await page.locator(".gcv3-cta").getAttribute("href"),"#/a/hyundai-hr-motor-d4cb");
    await page.getByRole("button",{name:"Próximo destaque"}).click();
    assert.equal(await page.locator(".gcv3-cta").getAttribute("href"),"#/a/kia-bongo-motor-d4cb",
      "segunda aplicação tem banner próprio e link próprio");
    await page.getByRole("button",{name:"Próximo destaque"}).click();
    assert.equal(await page.locator(".gcv3-cta").getAttribute("href"),"#/p/mobis/EXEMPLO-2",
      "produto sem aplicações aprovadas mantém link ao SKU físico");
    assert.match(await page.locator(".gcv3-topo > span").last().textContent()||"",/03\s*\/\s*03/);
    assert.deepEqual(erros,[]);
    await context.close();
  }
  {
    const {context,page,erros}=await abrir({ambiente:"teste",venda_habilitada:false,previaSimulada:true},390);
    assert.equal(await page.locator(".m2-produto").count(),1,"prévia sinalizada mostra produto de consulta");
    assert.equal(await page.locator(".m2-foto-produto .ico-peca").count(),0,"não substituir fotografia por ícone de sistema");
    assert.equal(await page.locator(".m2-foto-produto .m2-sem-foto-real").count(),1,"quadro sem fotografia real é identificado claramente");
    assert.equal(await page.locator(".m2-foto-produto").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 255, 255)","fundo branco puro no catálogo");
    assert.equal(await page.locator(".m2-foto-link").getAttribute("href"),"#/p/mobis/CI003696","foto da peça abre ficha do SKU físico, não WhatsApp nem aplicação legada sem prova");
    assert.equal(await page.locator('a[href*="legada-sem-prova"]').count(),0,"aprovação legada sem indexação não cria link para página filha");
    const antes=page.url(),abas=context.pages().length;
    await page.locator(".m2-foto-link").click();
    await page.getByRole("dialog",{name:"Detalhes do produto"}).waitFor();
    await page.locator(".ma-ficha-retratil h3").waitFor();
    assert.equal(page.url(),antes,"ficha não navega");
    assert.equal(context.pages().length,abas,"ficha não abre aba");
    await page.getByRole("button",{name:"Fechar ficha",exact:true}).click();
    assert.equal(await page.locator(".ma-ficha-retratil").count(),0);

    assert.equal(await page.locator(".gcv3-cta").getAttribute("href"),"#/loja/mobis/veiculo/HR",
      "produto de prévia nunca entra no banner automaticamente: só aparecem os veículos institucionais");
    await page.getByRole("button",{name:"Próximo destaque"}).click();
    assert.equal(await page.locator(".gcv3-cta").getAttribute("href"),"#/loja/mobis/veiculo/Bongo",
      "Bongo em preparação navega à sua própria busca, não à página pendente");
    assert.equal(await page.locator(".gcv3-sku").count(),0,"nenhum SKU automático no destaque");
    assert.equal(await page.locator(".gcv3-preco").count(),0,"prévia não mostra preço");
    assert.equal(await page.locator("#m2-empresa").count(),0,"institucional não ocupa home");
    assert.deepEqual(erros,[]);
    await context.close();
  }
  {
    const {context,page,erros}=await abrir({ambiente:"teste",venda_habilitada:false},390);
    await page.locator(".ms-navegacao a[href=\"#/loja/mobis/empresa\"]:visible").first().click();
    await page.locator("#m2-empresa").waitFor();
    assert.equal(new URL(page.url()).hash,"#/loja/mobis/empresa","empresa tem página dedicada");
    assert.equal(await page.locator(".m2-catalogo").count(),0,"empresa não duplica catálogo");
    await verificarIdentidadeMA(page,"tecnico");
    await page.goto(base+"#/loja/mobis/empresa");
    await page.locator("#m2-empresa").waitFor();
    await verificarIdentidadeMA(page,"tecnico");
    await page.reload();
    await page.locator("#m2-empresa").waitFor();
    await verificarIdentidadeMA(page,"tecnico");
    assert.equal(await page.locator(".m2-catalogo").count(),0,"acesso direto e recarga preservam a página institucional");
    assert.deepEqual(erros,[]);
    await context.close();
  }
  {
    const {context,page,consultas,erros}=await abrir({ambiente:"teste",venda_habilitada:false},390,false,false,true);
    assert.ok(consultas.length>=2,"falha HTTP 503 transitória deve refazer a consulta uma vez");
    assert.equal(await page.locator(".m2-catalogo-discreto").count(),1,"a vitrine recupera sem esconder a ausência de produtos publicados");
    assert.equal(await page.locator(".m2-catalogo").getByText("Não foi possível carregar o catálogo.",{exact:true}).count(),0,"não mantém erro após recuperação");
    assert.deepEqual(erros,[],"sem exceções JavaScript no retry");
    resultados.push({resiliencia:"HTTP 503 transitório recuperado com uma nova tentativa — SIMULADO"});
    await context.close();
  }
  {
    const {context,page,consultas,erros}=await abrir({ambiente:"producao",venda_habilitada:false,marcasSimuladas:true},390);
    assert.equal(await page.locator(".m2-produto").count(),1);
    const marca=page.getByRole("button",{name:"MARCA-B",exact:true});
    await marca.click();
    await page.locator('[data-sku-fisico="B-0"]').waitFor();
    assert.equal(await page.locator(".m2-produto").count(),24);
    assert.ok(consultas.some(q=>q.marca==="MARCA-B"&&q.pagina===1));
    await page.locator(".m2-paginas").getByRole("button",{name:/Próxima/}).click();
    await page.locator('[data-sku-fisico="B-24"]').waitFor();
    assert.equal(await page.locator(".m2-produto").count(),1);
    assert.ok(consultas.some(q=>q.marca==="MARCA-B"&&q.pagina===2));
    await page.getByRole("button",{name:"Todas",exact:true}).click();
    await page.locator('[data-sku-fisico="A-0"]').waitFor();
    assert.deepEqual(erros,[]);
    await context.close();
    resultados.push({marcas:"Faceta global, filtro servidor, página 2 e limpeza - SIMULADO"});
  }
  resultados.push({guardas:"produto sintético ausente em todos os ambientes, inclusive em falha de API",filtros:"cascata única, limpar filtros, busca textual e SKU/OEM exato verificados"});
  console.log(JSON.stringify(resultados,null,2));
} catch (erro) {
  resultados.push({erro:String(erro),stack:erro.stack});
  throw erro;
} finally {
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await writeFile(dir+"resultado-SIMULADO.json",JSON.stringify({simulado:true,resultados},null,2));
}
