import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tratarOAuth,redirectValido,metadataRecursoMcp,type OAuthPortas} from './oauth.ts';
import {sha256Hex} from './cripto.ts';
import {b64u} from '../estado.ts';
import {urlsMcp} from './urls_homologacao.ts';
const base='https://conecta-sintetico.test/functions/v1/conecta-gateway',redirect='https://cliente.example/cb';
const verifier='v'.repeat(43),challenge=b64u(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
function ambiente(){
 const calls:{fn:string;p:Record<string,unknown>}[]=[];let pedido:any=null,aprovado=false,consumido=false;
 const p:OAuthPortas={baseURL:base,appURL:'https://painel.example/',segredo:async()=> 'SEGREDO-APENAS-SINTETICO',limite:async()=>true,rpc:async(fn,a)=>{
   calls.push({fn,p:a});if(fn==='oauth_pair_iniciar'){pedido=a;return {data:{ok:true}}}
   if(fn==='oauth_pair_trocar'){if(!aprovado||consumido||a.p_codigo_hash!==pedido?.p_codigo_hash||a.p_cliente_hash!==pedido.p_cliente_hash||a.p_redirect!==pedido.p_redirect||a.p_challenge!==pedido.p_challenge)return {data:null};consumido=true;return {data:{escopos:['bling:consultar'],offline:true,expira_em:new Date(Date.now()+600000).toISOString()}}}
   return {data:null};
 }};
 const chamar=(path:string,body?:unknown,headers:Record<string,string>={})=>tratarOAuth(new Request(base+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)}),p);
 const registrar=async()=>{const r=await chamar('/oauth/register',{redirect_uris:[redirect],client_name:'Cliente SIMULADO',token_endpoint_auth_method:'none'});assert.equal(r!.status,201);return (await r!.json()).client_id as string};
 return {p,calls,chamar,registrar,aprovar:()=>aprovado=true,get pedido(){return pedido}};
}
test('redirect fechado: HTTPS público e loopback HTTP; sem credencial ou fragmento',()=>{
 for(const u of [redirect,'http://127.0.0.1:8123/cb','http://localhost:8123/cb'])assert.equal(redirectValido(u),true,u);
 for(const u of ['http://cliente.example/cb','https://127.0.0.1/cb','https://a.internal/cb','https://u:p@cliente.example/cb','https://cliente.example/#token','javascript:alert(1)'])assert.equal(redirectValido(u),false,u);
});
test('discovery público não consulta segredo nem dados da loja',async()=>{
 const a=ambiente();a.p.segredo=async()=>{throw Error('não pode ler')};
 for(const path of ['/.well-known/oauth-protected-resource','/oauth/.well-known/oauth-authorization-server']){const r=await a.chamar(path);assert.equal(r!.status,200);assert.equal(a.calls.length,0)}
});
test('proxy Edge: prefixo curto preserva discovery público e DCR; caminhos vizinhos são recusados',async()=>{
 const a=ambiente(),interno='http://edge-runtime/conecta-gateway';
 for(const path of ['/.well-known/oauth-protected-resource','/oauth/.well-known/openid-configuration']){
  const r=await tratarOAuth(new Request(interno+path),a.p);assert.equal(r!.status,200);
  const metadata=await r!.json();assert.equal(metadata.resource??metadata.issuer,metadata.resource?base:base+'/oauth');
 }
 const r=await tratarOAuth(new Request(interno+'/oauth/register',{method:'POST',body:JSON.stringify({redirect_uris:[redirect],client_name:'Proxy SIMULADO'})}),a.p);
 assert.equal(r!.status,201);assert.equal(a.calls.length,0);
 for(const path of ['/outro/oauth/register','/conecta-gateway-falso/oauth/register','/functions/v1/conecta-gateway-falso/oauth/register'])assert.equal(await tratarOAuth(new Request('http://edge-runtime'+path),a.p),null);
});
test('DCR → authorize → PKCE → token: consentimento obrigatório, token opaco e uso único',async()=>{
 const a=ambiente(),client=await a.registrar();
 const q=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',scope:'bling:consultar offline_access',resource:base});
 const auth=await a.chamar('/oauth/authorize?'+q);assert.equal(auth!.status,302);assert.match(auth!.headers.get('location')!,/^https:\/\/painel.example\/#\/autorizar-agente\?c=/);
 const code=new URLSearchParams(new URL(auth!.headers.get('location')!).hash.split('?')[1]).get('c')!;
 assert.equal(a.pedido.p_codigo_hash,await sha256Hex(code));assert.deepEqual(a.pedido.p_escopos,['bling:consultar']);assert.ok(!JSON.stringify(a.pedido).includes(verifier));
 const token=new URLSearchParams({client_id:client,grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:redirect,resource:base});
 assert.equal((await (await a.chamar('/oauth/token',token.toString()))!.json()).error,'invalid_grant');
 a.aprovar();const r=await a.chamar('/oauth/token',token.toString()),data=await r!.json();assert.equal(r!.status,200);assert.match(data.access_token,/^[\w-]{43}\.[\w-]{43}$/);assert.match(data.refresh_token,/^r1\.[\w-]{43}\.[\w-]{43}$/);assert.equal(r!.headers.get('cache-control'),'no-store');assert.doesNotMatch(JSON.stringify(data),/SEGREDO|eyJ/);
 assert.equal((await (await a.chamar('/oauth/token',token.toString()))!.json()).error,'invalid_grant');
});
test('registro adulterado, redirect não registrado, PKCE fraco e recurso alheio não iniciam pedido',async()=>{
 const a=ambiente(),client=await a.registrar(),q=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',scope:'bling:consultar',resource:base});
 for(const [k,v] of [['client_id',client+'x'],['redirect_uri','https://outro.example/cb'],['code_challenge_method','plain'],['code_challenge','curto'],['resource','https://outro.example/mcp'],['scope','aprovacoes:aprovar']]){
  const ruim=new URLSearchParams(q);ruim.set(k,v);const r=await a.chamar('/oauth/authorize?'+ruim);assert.ok(r!.status>=400,k);
 }
 assert.equal(a.calls.length,0);
});
test('parâmetro duplicado, Basic e pedido excessivo falham sem emitir token',async()=>{
 const a=ambiente(),client=await a.registrar();
 for(const raw of [new URLSearchParams({client_id:client,grant_type:'refresh_token',refresh_token:'errado'}).toString(),'client_id='+encodeURIComponent(client)+'&client_id=outro']){
   const r=await a.chamar('/oauth/token',raw);assert.ok(r!.status>=400);
 }
 const r=await a.chamar('/oauth/token',new URLSearchParams({client_id:client}).toString(),{Authorization:'Basic c2ludGV0aWNv'});assert.equal(r!.status,401);assert.equal(a.calls.length,0);
});
test('limite e falta de configuração negam sem tocar dados',async()=>{
 const a=ambiente();a.p.limite=async()=>false;assert.equal((await a.chamar('/oauth/register',{}))!.status,429);assert.equal(a.calls.length,0);
 a.p.limite=async()=>true;a.p.segredo=async()=>undefined;assert.equal((await a.chamar('/oauth/register',{}))!.status,503);
});

// ---- recurso (audiência) do conector-mcp ----
const mcp='https://conecta-sintetico.test/functions/v1/conector-mcp';
test('recurso conector-mcp: authorize grava p_recurso e só aceita escopos mcp:*; o recurso antigo só aceita os antigos',async()=>{
 const a=ambiente();a.p.recursoMcp=mcp;const client=await a.registrar();
 const q=(extra:Record<string,string>)=>'/oauth/authorize?'+new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',...extra});
 const ok=await a.chamar(q({scope:'mcp:leitura mcp:propor offline_access',resource:mcp}));assert.equal(ok!.status,302);
 assert.equal(a.pedido.p_recurso,'conector-mcp');assert.deepEqual(a.pedido.p_escopos,['mcp:leitura','mcp:propor']);
 const padrao=await a.chamar(q({resource:mcp}));assert.equal(padrao!.status,302);assert.deepEqual(a.pedido.p_escopos,['mcp:leitura'],'escopo padrão do recurso MCP é só leitura');
 const antigo=await a.chamar(q({scope:'produtos:ler',resource:base}));assert.equal(antigo!.status,302);assert.equal(a.pedido.p_recurso,'conecta-gateway');
 const semRecurso=await a.chamar(q({scope:'produtos:ler'}));assert.equal(semRecurso!.status,302);assert.equal(a.pedido.p_recurso,'conecta-gateway');
 const todos=await a.chamar(q({scope:'produtos:ler bling:consultar mcp:leitura mcp:propor offline_access',resource:mcp}));assert.equal(todos!.status,302);assert.deepEqual(a.pedido.p_escopos,['mcp:leitura','mcp:propor'],'pedido de todos os escopos: concede só os do recurso MCP');
 const todosAntigo=await a.chamar(q({scope:'produtos:ler mcp:leitura',resource:base}));assert.equal(todosAntigo!.status,302);assert.deepEqual(a.pedido.p_escopos,['produtos:ler'],'recurso antigo nunca recebe escopo mcp:*');
 const n=a.calls.length;
 for(const [extra,erro] of [[{scope:'produtos:ler',resource:mcp},'invalid_scope'],[{scope:'mcp:leitura',resource:base},'invalid_scope'],[{scope:'mcp:leitura'},'invalid_scope'],[{scope:'desconhecido:x',resource:mcp},'invalid_scope'],[{scope:'mcp:leitura',resource:'https://outro.example/x'},'invalid_target']] as const){
  const r=await a.chamar(q({...extra}));assert.equal(r!.status,400,JSON.stringify(extra));assert.equal((await r!.json()).error,erro,JSON.stringify(extra));
 }
 assert.equal(a.calls.length,n,'pedidos recusados não tocam o banco');
});
test('recurso conector-mcp: sem recursoMcp configurado, o recurso MCP é recusado (alvo inválido)',async()=>{
 const a=ambiente(),client=await a.registrar();
 const r=await a.chamar('/oauth/authorize?'+new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',scope:'mcp:leitura',resource:mcp}));
 assert.equal(r!.status,400);assert.equal((await r!.json()).error,'invalid_target');
});
test('metadado do recurso antigo NÃO anuncia mcp:* (cliente real pede o que é anunciado)',async()=>{
 const a=ambiente(),r=await a.chamar('/.well-known/oauth-protected-resource'),m=await r!.json();
 assert.ok(m.scopes_supported.includes('produtos:ler'));assert.ok(!m.scopes_supported.some((x:string)=>x.startsWith('mcp:')));
});
test('discovery do emissor anuncia os escopos mcp:* além dos antigos',async()=>{
 const a=ambiente(),r=await a.chamar('/oauth/.well-known/oauth-authorization-server'),m=await r!.json();
 assert.ok(m.scopes_supported.includes('mcp:leitura')&&m.scopes_supported.includes('mcp:propor')&&m.scopes_supported.includes('produtos:ler'));
 for(const e of m.scopes_supported)assert.doesNotMatch(e,/aprovar|executar|admin/);
});

test('MCP: DCR com refresh declarado permite oferecer renovação ao lojista sem offline_access; não amplia escopos',async()=>{
 const a=ambiente();a.p.recursoMcp=mcp;
 for(const [grant_types,esperado] of [[['authorization_code','refresh_token'],true],[['authorization_code'],false],[undefined,false]] as const){
  const reg=await a.chamar('/oauth/register',{redirect_uris:[redirect],client_name:'Cliente SIMULADO',grant_types});assert.equal(reg!.status,201);
  const client_id=(await reg!.json()).client_id;
  const q=new URLSearchParams({client_id,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',resource:mcp,scope:'mcp:leitura mcp:propor'});
  assert.equal((await a.chamar('/oauth/authorize?'+q))!.status,302);
  assert.equal(a.pedido.p_offline,esperado);assert.deepEqual(a.pedido.p_escopos,['mcp:leitura','mcp:propor']);
  q.set('scope','mcp:leitura offline_access');assert.equal((await a.chamar('/oauth/authorize?'+q))!.status,302);assert.equal(a.pedido.p_offline,true);
 }
});

test('MCP: client_id DCR legado sem campo renovacaoDeclarada oferece renovação em conector-mcp sem ampliar conecta-gateway',async()=>{
 const a=ambiente();a.p.recursoMcp=mcp;
 const payload=b64u(new TextEncoder().encode(JSON.stringify({nome:'ChatGPT',uris:[redirect],n:'legado-antes-568'})));
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('SEGREDO-APENAS-SINTETICO'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=b64u(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('conecta.oauth.cliente.v1\n'+payload))));
 const clientIdLegado=`c1.${payload}.${sig}`;
 const mcpReq=new URLSearchParams({client_id:clientIdLegado,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',resource:mcp,scope:'mcp:leitura mcp:propor'});
 assert.equal((await a.chamar('/oauth/authorize?'+mcpReq))!.status,302);
 assert.equal(a.pedido.p_offline,true);assert.deepEqual(a.pedido.p_escopos,['mcp:leitura','mcp:propor']);
 const gwReq=new URLSearchParams({client_id:clientIdLegado,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',resource:base,scope:'produtos:ler'});
 assert.equal((await a.chamar('/oauth/authorize?'+gwReq))!.status,302);
 assert.equal(a.pedido.p_offline,false);assert.deepEqual(a.pedido.p_escopos,['produtos:ler']);
});

test('homologação: discovery canônico, proxy interno, consentimento isolado e recurso exato',async()=>{
 const vars:Record<string,string>={SUPABASE_URL:'http://kong:8000',PAIR_AMBIENTE:'sintetico',MCP_HOMOLOGACAO_URL:'https://mcp.example/functions/v1/conector-mcp',MCP_HOMOLOGACAO_EMISSOR:'https://auth.example/functions/v1/conecta-gateway/oauth',MCP_HOMOLOGACAO_PAINEL:'https://painel.example/conecta.html'};
 const urls=urlsMcp(k=>vars[k]);
 const a=ambiente();Object.assign(a.p,{baseURL:urls.baseURL,recursoMcp:urls.urlRecurso,appURL:urls.appURL});
 const discovery=metadataRecursoMcp(urls.urlRecurso,urls.baseURL);
 assert.equal(discovery.resource,vars.MCP_HOMOLOGACAO_URL);assert.deepEqual(discovery.authorization_servers,[vars.MCP_HOMOLOGACAO_EMISSOR]);
 const meta=await tratarOAuth(new Request('http://edge-runtime/conecta-gateway/oauth/.well-known/oauth-authorization-server',{headers:{host:'outro.example','x-forwarded-host':'outro.example'}}),a.p);
 const m=await meta!.json();assert.equal(m.issuer,vars.MCP_HOMOLOGACAO_EMISSOR);assert.equal(m.token_endpoint,m.issuer+'/token');assert.equal(m.registration_endpoint,m.issuer+'/register');
 const client_id=await a.registrar();
 const q=new URLSearchParams({client_id,redirect_uri:redirect,response_type:'code',state:'state-sintetico',code_challenge:challenge,code_challenge_method:'S256',scope:'mcp:leitura mcp:propor',resource:urls.urlRecurso});
 const auth=await a.chamar('/oauth/authorize?'+q);
 assert.equal(auth!.status,302);const loc=new URL(auth!.headers.get('location')!);assert.equal(loc.origin+loc.pathname,vars.MCP_HOMOLOGACAO_PAINEL);assert.ok(loc.hash.startsWith('#/autorizar-agente?c='));
 assert.equal(a.pedido.p_recurso,'conector-mcp');assert.deepEqual(a.pedido.p_escopos,['mcp:leitura','mcp:propor']);
 const n=a.calls.length;
 for(const alvo of ['http://kong:8000/functions/v1/conector-mcp',urls.urlRecurso+'/',urls.urlRecurso+'?x=1','https://outro.example/functions/v1/conector-mcp']){
  q.set('resource',alvo);const r=await a.chamar('/oauth/authorize?'+q);assert.equal(r!.status,400);assert.equal((await r!.json()).error,'invalid_target');
 }
 assert.equal(a.calls.length,n);
});
