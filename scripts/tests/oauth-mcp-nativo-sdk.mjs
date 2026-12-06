// SDK MCP real + emissor e gateway nativo reais em loopback.
 // Banco, consentimento e identidade física são fixtures. Nenhuma credencial externa.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tratarOAuth,metadataRecursoMcp} from '../../supabase/functions/_shared/pair/oauth.ts';
import {tratarMcp} from '../../supabase/functions/_shared/conector/gateway.ts';
import {sha256Hex,separarToken} from '../../supabase/functions/_shared/pair/cripto.ts';
if(!process.env.MCP_SDK_DIR)throw Error('SDK efêmero ausente');
const sdk=p=>pathToFileURL(resolve(process.env.MCP_SDK_DIR,'dist/esm',p)).href;
const {Client}=await import(sdk('client/index.js'));
const {StreamableHTTPClientTransport}=await import(sdk('client/streamableHttp.js'));
const L='fa665000-0000-0000-0000-000000000001',U='fa665000-0000-0000-0000-000000000002',S='fa665000-0000-0000-0000-000000000003',P='fa665000-0000-0000-0000-000000000004',T='fa665000-0000-0000-0000-000000000005';
const escopos=['mcp:leitura','mcp:propor'];
const argsReserva={tarefa_id:T,produto_id:P,sku:'CI-665'};
let base,emissor,flow,aprovado=false,revogado=false,expirado=false,hashes,refreshHash,refreshCalls=0,autorizaCalls=0,reservas=0;
const auditorias=[];
const respostaToken=()=>({data:{escopos,offline:true,expira_em:new Date(Date.now()+900000).toISOString()}});
const oauth={get baseURL(){return emissor},get recursoMcp(){return base},appURL:'https://painel-sintetico.example/',segredo:async()=> 'SEGREDO-SINTETICO',limite:async()=>true,async rpc(fn,p){
 if(fn==='oauth_pair_iniciar'){autorizaCalls++;assert.equal(p.p_recurso,'conector-mcp');assert.deepEqual(p.p_escopos,escopos);assert.equal(p.p_offline,true);flow=p;return {data:{ok:true}}}
 if(fn==='oauth_pair_trocar'){
  if(!aprovado||hashes||p.p_codigo_hash!==flow.p_codigo_hash||p.p_cliente_hash!==flow.p_cliente_hash||p.p_redirect!==flow.p_redirect||p.p_challenge!==flow.p_challenge)return {data:null};
  hashes=p;refreshHash=p.p_refresh_hash;return respostaToken();
 }
 if(fn==='oauth_pair_renovar'){
  if(revogado||p.p_refresh_hash!==refreshHash||p.p_cliente_hash!==flow.p_cliente_hash)return {data:null};
  refreshCalls++;hashes=p;refreshHash=p.p_novo_refresh_hash;expirado=false;return respostaToken();
 }
 if(fn==='oauth_pair_revogar'){
  if(p.p_cliente_hash===flow.p_cliente_hash&&p.p_hash===refreshHash)revogado=true;
  return {data:true};
 }
 throw Error('RPC OAuth inesperada');
}};
const portas={get urlRecurso(){return base},validarChave:async()=>null,
 validarOAuth:async(h,s)=>!revogado&&!expirado&&hashes?.p_token_hash===h&&hashes?.p_sal_hash===s?{chave_id:S,loja_id:L,criada_por:U,nome:'SDK SIMULADO',via:'oauth',escopos:['leitura','propor']}:null,
 limite:async id=>{assert.equal(id,S);return true},
 contexto:c=>({origem:'gateway_mcp',lojaId:c.loja_id,userId:c.criada_por,dados:{},admin:{
  async rpc(fn,p){
   assert.equal(fn,'mcp_reservar_tarefa_individual');
   assert.deepEqual(p,{p_loja:L,p_dono:'oauth:'+S,p_tarefa:T,p_produto:P,p_sku:'CI-665'});
   reservas++;return {data:{ok:true,tarefa_id:T,tentativa:1,prazo_em:'2026-12-06T12:00:00Z',produto:{id:P,sku:'CI-665',bling_id:'66501'},campos_autorizados:['codigo:oem']},error:null};
  },from(){throw Error('leitura inesperada')}
 },rpc:async(fn,p)=>{assert.equal(fn,'agente_chamada_registrar');assert.equal(p.p_loja,L);assert.equal(p.p_pair_sessao,S);assert.equal(p.p_mcp_chave,null);auditorias.push(p);return {data:null,error:null}}})
};
const servidor=createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const ch of req)chunks.push(ch);const body=Buffer.concat(chunks).toString();const u=new URL(req.url,base);
  if(u.pathname===new URL(base).pathname+'/.well-known/oauth-protected-resource'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(metadataRecursoMcp(base,emissor)));return;
  }
  const interna=new URL(u);if(interna.pathname.startsWith('/functions/v1/'))interna.pathname=interna.pathname.slice('/functions/v1'.length);
  const request=new Request(interna,{method:req.method,headers:req.headers,...(req.method==='POST'?{body}:{})});
  const o=await tratarOAuth(request,oauth);if(o){res.writeHead(o.status,Object.fromEntries(o.headers));res.end(await o.text());return}
  if(u.pathname!==new URL(base).pathname){res.writeHead(404);res.end('{}');return}
  const r=await tratarMcp({metodo:req.method,cabecalhos:req.headers,corpo:body},portas);
  res.writeHead(r.status,r.cabecalhos);res.end(r.corpo||undefined);
 }catch(e){console.error('Falha fixture nativa:',e instanceof Error?e.message:'erro');res.writeHead(503);res.end('{}')}
});
servidor.listen(0,'127.0.0.1');await once(servidor,'listening');
const raiz='http://127.0.0.1:'+servidor.address().port+'/functions/v1';
base=raiz+'/conector-mcp';emissor=raiz+'/conecta-gateway';
let clientInfo,tokens,verifier,authorizeURL,redirects=0;
const provider={
 get redirectUrl(){return new URL('http://127.0.0.1:'+servidor.address().port+'/callback')},
 get clientMetadata(){return {client_name:'SDK MCP NATIVO SIMULADO',redirect_uris:[this.redirectUrl.href],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code'],scope:'mcp:leitura mcp:propor'}},
 state:()=>'state-apenas-sintetico',clientInformation:()=>clientInfo,saveClientInformation:i=>{clientInfo=i},tokens:()=>tokens,saveTokens:t=>{tokens=t},saveCodeVerifier:v=>{verifier=v},codeVerifier:()=>verifier,redirectToAuthorization:u=>{authorizeURL=u;redirects++},
 invalidateCredentials:scope=>{if(scope==='all'||scope==='client')clientInfo=undefined;if(scope==='all'||scope==='tokens')tokens=undefined}
};
let client=new Client({name:'teste-oauth-nativo',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base),{authProvider:provider});
const chamar=()=>client.callTool({name:'conecta__enriquecimento__reivindicar',arguments:argsReserva});
const ping=token=>fetch(base,{method:'POST',headers:{authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'ping'})});
try{
 await assert.rejects(client.connect(transport));assert.ok(authorizeURL);assert.ok(clientInfo?.client_id);
 const a=await fetch(authorizeURL,{redirect:'manual'});assert.equal(a.status,302);
 const code=new URLSearchParams(new URL(a.headers.get('location')).hash.split('?')[1]).get('c');assert.ok(code);
 assert.equal(flow.p_codigo_hash,await sha256Hex(code));assert.equal(flow.p_challenge,authorizeURL.searchParams.get('code_challenge'));
 aprovado=true;await transport.finishAuth(code);assert.ok(separarToken(tokens.access_token));assert.ok(tokens.refresh_token);
 assert.deepEqual(tokens.scope.split(' ').sort(),[...escopos,'offline_access'].sort());
 const antigo={...tokens};await client.close();
 client=new Client({name:'teste-oauth-nativo',version:'1.0.0'});transport=new StreamableHTTPClientTransport(new URL(base),{authProvider:provider});await client.connect(transport);
 assert.ok((await client.listTools()).tools.some(t=>t.name==='conecta__enriquecimento__reivindicar'));
 let r=await chamar();assert.equal(r.isError,false);assert.equal(JSON.parse(r.content[0].text).tentativa,1);assert.equal(reservas,1);
 expirado=true;r=await chamar();assert.equal(r.isError,false);assert.equal(JSON.parse(r.content[0].text).tentativa,1);
 assert.equal(reservas,2);assert.equal(refreshCalls,1);assert.equal(autorizaCalls,1);assert.equal(redirects,1);
 assert.notEqual(tokens.access_token,antigo.access_token);assert.notEqual(tokens.refresh_token,antigo.refresh_token);
 assert.deepEqual(tokens.scope.split(' ').sort(),antigo.scope.split(' ').sort());
 assert.equal((await ping(antigo.access_token)).status,401);
 const replay=await fetch(emissor+'/oauth/token',{method:'POST',body:new URLSearchParams({client_id:clientInfo.client_id,grant_type:'refresh_token',refresh_token:antigo.refresh_token})});
 assert.equal(replay.status,400);assert.equal((await replay.json()).error,'invalid_grant');
 const revoke=await fetch(emissor+'/oauth/revoke',{method:'POST',body:new URLSearchParams({client_id:clientInfo.client_id,token:tokens.refresh_token})});
 assert.equal(revoke.status,200);assert.equal(revogado,true);
 await assert.rejects(chamar());assert.equal(reservas,2);
 assert.equal(auditorias.length,2);assert.equal(refreshCalls,1);
 console.log('META OAuth MCP nativo: SDK real, DCR sem offline_access explícito, recurso correto, refresh automático rotativo, mesma sessão/tarefa/tentativa, replay e revogação recusados. BANCO E CONSENTIMENTO SIMULADOS.');
}finally{await client.close();servidor.closeAllConnections();await new Promise(ok=>servidor.close(ok))}
