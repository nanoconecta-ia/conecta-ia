// Homologação somente de leitura da publicação real. Nunca simula o catálogo.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
const require=createRequire(root+"painel/package.json"),{chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const base="https://www.mobisautopecas.com.br/";
const esperado=process.env.GITHUB_SHA?.slice(0,7);
assert.ok(esperado,"GITHUB_SHA identifica o release esperado");
let versao;
for(let i=0;i<18;i++){
 const r=await fetch(base+"version.json?release="+esperado+"&tentativa="+i,{cache:"no-store"});
 if(r.ok){versao=await r.json();if(versao.commit===esperado)break;}
 await new Promise(r=>setTimeout(r,5000));
}
assert.equal(versao?.commit,esperado,"version.json deve corresponder ao commit publicado");
const dir=root+"evidencias-publicacao/";await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
const resultados=[];
try{
 for(const width of [360,390,412,1280]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block"});
  const page=await context.newPage(),errors=[],rede=[];page.on("pageerror",e=>errors.push(e.message));
  page.on("requestfailed",r=>rede.push({url:r.url(),erro:r.failure()?.errorText}));
  const cdp=await context.newCDPSession(page);
  await cdp.send("Network.enable");await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
  try{
  const consulta=page.waitForResponse(r=>r.url().endsWith("/functions/v1/loja-publica"),{timeout:45000});
  await page.goto(base+"?release="+esperado+"#/loja/mobis");
  await page.locator('[data-mobis-layout="aprovado-v2"]').waitFor();
  assert.equal(await page.locator('[data-mobis-modelo="tecnico"]').count(),1,"Modelo 02 Técnico deve ser a vitrine inicial sem publicação alternativa");
  assert.equal(await page.locator('[data-ma-showroom="premium"]').count(),1,"Showroom Premium aprovado");
  const ordemEntrada=await page.locator('main .m2-bloco-modular').evaluateAll(els=>els.map(el=>el.getAttribute("data-modulo")));
  assert.deepEqual(ordemEntrada,["banner","taxonomia","montadoras","catalogo","empresa"],"Modelo 02: composição aprovada");
  assert.equal(await page.locator(".ms-cabecalho .ms-pesquisa").count(),1,"busca única no cabeçalho");
  assert.equal(await page.locator('a[href*="conecta.html"]').count(),0,"sem link administrativo público");
  assert.equal(await page.locator('.ms-cabecalho').getByText("MA DISPLAY",{exact:false}).count(),0);
  for(const seletor of [".ms-logo img",".m4-rodape-marca img",".m2-modulo-empresa img"]){
    const logo=page.locator(seletor);
    assert.equal(await logo.count(),1,"logo único em "+seletor);
    const dadosLogo=await logo.evaluate(async el=>{el.loading="eager";await el.decode();return {src:el.currentSrc,w:el.naturalWidth,h:el.naturalHeight};});
    assert.match(dadosLogo.src,/mobis-logo-oficial-2027/);
    assert.equal(dadosLogo.w,2172);assert.equal(dadosLogo.h,724);
    const arquivo=await page.request.get(dadosLogo.src);assert.ok(arquivo.ok());
    assert.equal(createHash("sha256").update(await arquivo.body()).digest("hex"),"d37d65925c5ff7ed03a5ca8607a4dbb05ad368427f52a3535a31a16ff1f03d21","PNG oficial aprovado");
  }
  assert.equal(await page.locator('[data-mobis-palette="branco-gelo"]').count(),1,"publicação usa paleta branca");
  // Modelo claro v4: banner fluido com a imagem do veículo correto de cada modelo; sem as fotos do Wikimedia nem mascotes.
  assert.equal(await page.locator('[data-mobis-visual="claro-v4"]').count(),1,"layout claro publicado");
  const hero=page.locator('.gcv3');
  await hero.waitFor();
  const fotos=[];
  const quantidade=await hero.locator('.gcv3-topo > span').last().textContent();
  if(/\/\s*03/.test(quantidade||"")) {
    for(let i=0;i<3;i++){
      const img=hero.locator('.gcv3-midia img');
      await img.waitFor();
      await img.evaluate(async i=>{if(!i.complete)await new Promise((ok,erro)=>{i.addEventListener('load',ok,{once:true});i.addEventListener('error',erro,{once:true});});});
      assert.equal(await img.evaluate(i=>i.naturalWidth>0),true,"fotografia de veículo carregou");
      fotos.push(await img.getAttribute("src"));
      await hero.getByRole('button',{name:"Próximo destaque"}).click();
    }
    assert.equal(new Set(fotos).size,3,"modelos distintos no carrossel sem repetir foto");
  }
  assert.equal(await page.locator('img[src*="veiculos-reais"],img[src*="mascotes"],img[src*="nano-equipe"]').count(),0,"sem as fotos do Wikimedia nem mascotes na loja");
  assert.equal(await page.locator('.mbi,.mgv,.m3-hero,.m3-faixa-sistemas').count(),0,"blocos duplicados removidos");

  assert.equal(await page.locator('.ms-cabecalho').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(17, 22, 28)',"cabeçalho do Modelo 02 usa o grafite aprovado #11161C");
   assert.equal(await page.locator('.ms-departamentos-lista button').count(),9,"nove ícones de sistema no Showroom Premium");
  assert.equal(await page.locator(".v-hero").count(),0);
  const r=await consulta;assert.equal(r.status(),200,"catálogo público deve carregar");
  const dados=await r.json();assert.equal(dados.loja.slug,"mobis");
  assert.equal(dados.loja.ambiente,"teste","loja deve permanecer em teste");
  assert.notEqual(dados.loja.venda_habilitada,true,"vendas não podem estar habilitadas");
  assert.ok(dados.produtos.every(p=>p.preco==null&&p.estoque==null),"sem preço ou estoque público");
  assert.equal(await page.locator(".ma-showroom-marcas").count(),1,"barra dinâmica de marcas");
  const icones=await page.locator(".ma-showroom-sistemas .ms-dep-icone img").evaluateAll(async els=>Promise.all(els.map(async el=>{el.loading="eager";await el.decode();return el.naturalWidth>0})));
  assert.equal(icones.length,9);assert.ok(icones.every(Boolean),"nove ícones 3D carregados");
  assert.equal(await page.locator(".m2-aviso-teste").count(),0,"aviso de ambiente de teste removido da vitrine (pedido do dono)");
  for(const bloco of ["cabecalho","banner","filtros","produtos","rodape"]){
    assert.equal(await page.locator('[data-bloco="'+bloco+'"]').count(),1,"bloco real V3 "+bloco);
  }
  assert.equal(await page.locator('[data-bloco="montadoras"],[data-bloco="taxonomia"]').count(),0,"grades antigas não publicadas");
  assert.equal(await page.locator(".m4-montadora-item,.m4-taxonomia-item").count(),0,"cartões grandes duplicados ausentes");
  assert.equal(await page.locator("#m2-atendimento,.m2-contato-form,#m2-lista").count(),0,"consulta e lista duplicadas ausentes");
  assert.equal(await page.locator(".ms-encontrar form").count(),1,"somente o formulário de aplicação aprovado permanece");
  assert.equal(await page.locator(".ms-pesquisa").count(),1,"somente uma barra de busca textual permanece");
  assert.equal(await page.locator(".m2-search,.m2-filtros").count(),0,"busca e filtros duplicados ausentes");
  assert.equal(await page.locator(".gcv3").count(),1,"um único carrossel de produtos e veículos");
  assert.equal(await page.locator(".ms-abertura,.ms-linha,.ms-consulta-rodape").count(),0,"abertura, linhas e faixa de contato duplicadas não montadas");
  assert.equal(await page.locator(".m4-linha-card,.m2-veiculo-grade").count(),0,"seções repetidas não aparecem");
  assert.equal(await page.locator(".m2-estado-compacto").count()<=1,true,"estado vazio nunca cria mais de um aviso");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"sem overflow "+width);
  assert.deepEqual(errors,[]);
  resultados.push({width,layout:"mobis-v3-site",catalogo:r.status(),produtos:dados.total,erros:errors});
  console.log("PUBLICADA "+width+"px OK "+esperado);
  }catch(e){resultados.push({width,erro:String(e),erros:errors,rede});throw e;}
  finally{await page.screenshot({path:dir+"mobis-publicada-"+width+".png",fullPage:true}).catch(()=>{});await context.close();}
 }
}finally{
 await browser.close();await writeFile(dir+"resultado.json",JSON.stringify({versao,resultados},null,2));
}
