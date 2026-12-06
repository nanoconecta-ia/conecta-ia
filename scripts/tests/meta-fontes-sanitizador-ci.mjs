// Laboratório OTS/WOFF2: somente fonte de pacote do Ubuntu, sem arquivos do lojista.
// Não é sandbox de produção e não atesta licença comercial.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,writeFile,copyFile,rm,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {triarFonteWeb} from "../../supabase/functions/_shared/fontes_web_preflight.ts";
if(process.env.GITHUB_ACTIONS!=="true"||process.env.META_FONTES_CI!=="1")throw Error("somente CI");
const dir=await mkdtemp(join(tmpdir(),"meta-fonte-ci-"));
const sha=b=>createHash("sha256").update(b).digest("hex");
const run=(cmd,args)=>execFileSync("/usr/bin/prlimit",["--as=536870912","--cpu=20","--fsize=16777216","--nofile=64","--",cmd,...args],{cwd:dir,env:{PATH:"/usr/bin:/bin",LANG:"C.UTF-8",HOME:dir},timeout:25000,maxBuffer:1024*1024,stdio:["ignore","pipe","pipe"]});
try{
 const original=join(dir,"original.ttf"),limpa=join(dir,"sanitizada.ttf"),derivada=join(dir,"sanitizada.woff2"),final=join(dir,"revalidada.ttf");
 await copyFile("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",original);
 const hashOriginal=sha(await readFile(original));
 run("/usr/bin/ots-sanitize",[original,limpa]);
 assert.ok((await stat(limpa)).size>0);
 run("/usr/bin/woff2_compress",[limpa]);
 const web=await readFile(derivada);
 assert.equal(triarFonteWeb(web).ok,true);
 run("/usr/bin/ots-sanitize",[derivada,final]);
 assert.ok((await stat(final)).size>0);
 const charset=run("/usr/bin/fc-query",["--format=%{charset}",final]).toString().trim().split(/\s+/);
 const ranges=charset.map(x=>x.split("-").map(y=>parseInt(y,16)));
 for(const letra of "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÁÀÂÃÉÊÍÓÔÕÚÜÇáàâãéêíóôõúüç-/."){
  const cp=letra.codePointAt(0);assert.ok(ranges.some(([a,b])=>a<=cp&&cp<=(b??a)),"glifo ausente U+"+cp.toString(16));
 }
 const falso=Buffer.alloc(64);falso.writeUInt32BE(0x774f4632,0);falso.writeUInt32BE(0x10000,4);falso.writeUInt32BE(64,8);falso.writeUInt16BE(1,12);falso.writeUInt32BE(64,16);falso.writeUInt32BE(8,20);
 assert.equal(triarFonteWeb(falso).ok,true,"fixture separa triagem de sanitização");
 for(const [nome,bytes] of [["cabecalho.woff2",falso],["truncada.woff2",web.subarray(0,Math.floor(web.length/2))],["disfarce.ttf",Buffer.from("<html>não é fonte</html>")]]){
  const input=join(dir,nome);await writeFile(input,bytes);
  assert.throws(()=>run("/usr/bin/ots-sanitize",[input,join(dir,nome+".saida.ttf")]),e=>typeof e.status==="number"&&e.status!==0,"OTS deve recusar "+nome);
 }
 assert.equal(sha(await readFile(original)),hashOriginal);
 console.log("META OTS: TTF de pacote sanitizado, WOFF2 gerado e revalidado, cobertura PT-BR, 3 arquivos inválidos recusados, original preservado. FIXTURE; SEM LICENÇA COMERCIAL OU PUBLICAÇÃO.");
 console.log(JSON.stringify({original_sha256:hashOriginal,derivado_sha256:sha(web),derivado_bytes:web.length,estado:"sanitizacao_fixture_conferida"}));
}finally{await rm(dir,{recursive:true,force:true})}
