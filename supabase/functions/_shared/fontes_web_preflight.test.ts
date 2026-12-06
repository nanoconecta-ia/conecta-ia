import {test} from "node:test";
import assert from "node:assert/strict";
import {triarFonteWeb,LIMITE_FONTE_WEB} from "./fontes_web_preflight.ts";
function fixture(){const b=new Uint8Array(64),d=new DataView(b.buffer);d.setUint32(0,0x774f4632);d.setUint32(4,0x00010000);d.setUint32(8,64);d.setUint16(12,1);d.setUint32(16,64);d.setUint32(20,8);return b}
test("META fonte web: cabeçalho sintético compatível não afirma fonte válida nem licença",()=>{
 assert.deepEqual(triarFonteWeb(fixture()),{ok:true,estado:"cabecalho_compativel",bytes:64,sfntBytes:64,tabelas:1});
 const b=new Uint8Array(80);b.set(fixture(),8);assert.equal(triarFonteWeb(b.subarray(8,72)).ok,true);
});
test("META fonte web: limites, assinatura, tamanho, flavor, reservado e blocos opcionais",()=>{
 for(const b of [new TextEncoder().encode("<svg><script>alert(1)</script></svg>".repeat(5)),new Uint8Array(LIMITE_FONTE_WEB+1),new Uint8Array(50)])assert.equal(triarFonteWeb(b).ok,false);
 for(const [offset,value,width] of [[0,0,4],[4,0x74746366,4],[8,63,4],[12,0,2],[12,129,2],[14,1,2],[16,1,4],[16,0xffffffff,4],[20,0,4],[20,0xffffffff,4],[28,48,4],[32,1,4],[36,1,4],[40,48,4],[44,1,4]]){
  const b=fixture(),d=new DataView(b.buffer);if(width===2)d.setUint16(offset,value);else d.setUint32(offset,value);
  assert.equal(triarFonteWeb(b).ok,false,"offset "+offset);
 }
});
