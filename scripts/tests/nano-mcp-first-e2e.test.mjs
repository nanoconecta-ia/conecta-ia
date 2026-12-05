// Homologação exclusivamente no runner descartável, com banco local e gateway real em loopback.
// OAuth: emissão/consentimento pelas RPCs reais; descoberta HTTP/PKCE do SDK na etapa separada do CI.
// O adaptador de teste abaixo implementa somente operações PostgREST necessárias às fixtures.
import assert from 'node:assert/strict';
import {test,before,after,afterEach} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {tratarMcp} from '../../supabase/functions/_shared/conector/gateway.ts';
import {BlingMock} from '../../supabase/functions/_shared/conector/bling_mock.ts';
import {despachar} from '../../supabase/functions/_shared/conector/despacho.ts';
import {dadosSupabase} from '../../supabase/functions/_shared/conector/dados.ts';
import {criarPsql,lit,aspas} from '../../supabase/functions/_shared/conector/psql_cliente.testutil.ts';
import {enfileirarPluginMcp} from '../../supabase/functions/_shared/agente/fila_plugin_mcp.ts';
import {pedidoNanoMcp,tarefaConfirmadaNanoMcp,alvoUnicoNanoMcp} from '../../painel/src/lib/nanoMcpFirst.ts';
import {verificarAgenteMcp} from '../../painel/src/lib/reconexaoMcp.ts';

assert.equal(process.env.GITHUB_ACTIONS,'true','somente CI descartável');
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGDATABASE,'conecta_teste');
assert.equal(process.env.PGUSER,'postgres');
const execAsync=promisify(execFile);
const psqlArgs=['-XqAt','-v','ON_ERROR_STOP=1','-d','conecta_teste'];
const localEnv={...process.env,PGOPTIONS:'-c statement_timeout=20000'};
const sql=q=>execFileSync('psql',[...psqlArgs,'-c',q],{env:localEnv,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
assert.equal(sql("select inet_server_addr()::text is not null and current_database()='conecta_teste'"),'t');
// O cliente SQL da aplicação neste teste atua como service_role, nunca como o cliente externo.
process.env.PGOPTIONS='-c role=service_role -c statement_timeout=20000';
const raw=criarPsql('conecta_teste');
const id=v=>{assert.match(v,/^[a-z_][a-z0-9_]*$/);return v};
const db={...raw,from(tab){
 const q=raw.from(tab);
 q.range=(a,b)=>{assert.equal(a,0,'fixture limitada a uma página');return q.limit(b-a+1)};
 q.like=(k,v)=>q.ilike(k,v);
 q.upsert=(rows,opts)=>({select:async cols=>{
  assert.equal(tab,'enriquecimento_tarefas');assert.deepEqual(opts,{onConflict:'id',ignoreDuplicates:true});
  const keys=Object.keys(rows[0]).map(id),fields=cols.split(',').map(id);
  const values=rows.map(r=>'('+keys.map(k=>lit(r[k])).join(',')+')').join(',');
  try{return {data:raw.json('with gravadas as (insert into public.enriquecimento_tarefas ('+keys.join(',')+') values '+values+' on conflict(id) do nothing returning '+fields.join(',')+") select coalesce(jsonb_agg(to_jsonb(gravadas)), '[]'::jsonb) from gravadas"),error:null}}catch(e){return {data:null,error:{message:e.message}}}
 }});
 q.insert=async row=>{assert.equal(tab,'agente_atividades');const keys=Object.keys(row).map(id);try{raw.sql('insert into public.agente_atividades ('+keys.join(',')+') values ('+keys.map(k=>lit(row[k])).join(',')+')');return {error:null}}catch(e){return {error:{message:e.message}}}};
 return q;
}};
const hash=x=>createHash('sha256').update(x).digest('hex');
const rand=()=>randomBytes(32).toString('base64url');
const L=randomUUID(),L2=randomUUID(),U=randomUUID(),U2=randomUUID();
const val=x=>aspas(String(x));
const rpc=async(fn,args)=>{const r=await db.rpc(fn,args);assert.equal(r.error,null,'RPC '+fn+' falhou');return r.data};
let server,url,A,B,seq=0,requestId,originalFetch=globalThis.fetch;
const logs=[],externas=[],rpcs=[];
const bling=new BlingMock();
const admin={...db,rpc:async(fn,args)=>{rpcs.push(fn);return db.rpc(fn,args)}};
async function emitir(loja=L,usuario=U,escopos=['mcp:leitura','mcp:propor']){
 const codigo=rand(),cliente=hash(rand()),redirect='http://127.0.0.1/callback',verifier=rand(),challenge=createHash('sha256').update(verifier).digest('base64url');
 const t=rand(),s=rand(),refresh=rand();
 const i=await rpc('oauth_pair_iniciar',{p_codigo_hash:hash(codigo),p_cliente_hash:cliente,p_redirect:redirect,p_challenge:challenge,p_state:'estado-sintetico',p_nome:'Cliente SIMULADO',p_escopos:escopos,p_offline:true,p_recurso:'conector-mcp'});
 assert.equal(i?.ok,true);
 // Mesmo consentimento do lojista usado pela suíte SQL oficial; sem token de produção.
 const claims=JSON.stringify({sub:usuario,amr:[{method:'password',timestamp:Math.floor(Date.now()/1000)}]});
 sql('begin; set local role authenticated; select set_config(\'request.jwt.claims\','+val(claims)+',true); select public.oauth_pair_aprovar('+[val(codigo),val(loja),'array['+escopos.map(val).join(',')+']','15','true'].join(',')+'); commit;');
 const troca=await rpc('oauth_pair_trocar',{p_codigo_hash:hash(codigo),p_cliente_hash:cliente,p_redirect:redirect,p_challenge:challenge,p_token_hash:hash(t),p_sal_hash:hash(s),p_refresh_hash:hash(refresh)});
 assert.ok(troca,'troca OAuth não confirmada');
 const sessao=await rpc('oauth_validar_para_recurso',{p_token_hash:hash(t),p_sal_hash:hash(s),p_recurso:'conector-mcp'});
 assert.equal(sessao?.loja_id,loja);assert.deepEqual([...sessao.escopos].sort(),[...escopos].sort());
 return {token:t+'.'+s,id:sessao.sessao_id,dono:'oauth:'+sessao.sessao_id,cliente,refresh,loja,usuario,t,s};
}
async function renovar(a){
 const t=rand(),s=rand(),ref=rand();
 // Mesma assinatura utilizada pela suíte SQL de OAuth.
 const r=await rpc('oauth_pair_renovar',{p_refresh_hash:hash(a.refresh),p_cliente_hash:a.cliente,p_token_hash:hash(t),p_sal_hash:hash(s),p_novo_refresh_hash:hash(ref)});
 assert.ok(r,'renovação não confirmada');
 const v=await rpc('oauth_validar_para_recurso',{p_token_hash:hash(t),p_sal_hash:hash(s),p_recurso:'conector-mcp'});
 assert.equal(v?.sessao_id,a.id,'renovação não deve transferir a credencial da tarefa');
 return {...a,t,s,refresh:ref,token:t+'.'+s};
}
async function chamar(a,method,params){
 const r=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+a.token,'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:++seq,method,params})});
 const j=await r.json();requestId=r.headers.get('x-request-id');assert.match(requestId??'',/^req_[a-f0-9]{20}$/);
 assert.ok(logs.some(l=>l.request_id===requestId),'correlação no log');
 if(method==='tools/call'&&r.status===200&&j.result)assert.equal(j.result._meta.request_id,requestId);
 return {http:r.status,j,id:requestId};
}
async function tool(a,name,args){
 const r=await chamar(a,'tools/call',{name,arguments:args});assert.equal(r.http,200);
 assert.ok(r.j.result,'JSON-RPC sem resultado');return {...r,erro:r.j.result.isError===true,dado:JSON.parse(r.j.result.content[0].text)};
}
async function ok(a,name,args){const r=await tool(a,name,args);assert.equal(r.erro,false,JSON.stringify(r.dado));return r.dado}
async function negar(a,name,args,esperado){const r=await tool(a,name,args);assert.equal(r.erro,true,'operação não foi recusada');if(esperado)assert.match(JSON.stringify(r.dado),esperado);return r}
const reserva='conecta__enriquecimento__reivindicar',propor='conecta__codigo__propor',concluir='conecta__enriquecimento__concluir';
const alvo=f=>({tarefa_id:f.tarefa,produto_id:f.produto,sku:f.sku});
const prop=(f,tentativa=1)=>({sku:f.sku,tarefa_id:f.tarefa,tentativa,tipo:'oem',valor:'SIM-OEM-'+f.sku,fonte:'Catálogo sintético CI, página 1',confianca:0.8});
const estado=f=>raw.json('select to_jsonb(t) from public.enriquecimento_tarefas t where id='+val(f.tarefa));
const produtoNovo=(loja=L,sku='SIM-'+randomUUID().slice(0,12))=>{
 const produto=randomUUID();const bling=String(100000+ ++seq);
 sql('insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,preco,estoque) values ('+[produto,loja,bling,sku,'Peça SIMULADA','A'].map(val).join(',')+',123.45,7)');
 return {produto,sku,loja};
};
async function fixture(a=A){
 const f=produtoNovo(a.loja);
 const p=alvoUnicoNanoMcp([{id:f.produto,sku:f.sku,nome:'Peça SIMULADA',situacao:'A'}],f.sku);
 const pedido=pedidoNanoMcp(a.loja,p,a.dono,true);
 const r=await enfileirarPluginMcp(db,pedido.loja_id,pedido.produto_ids,{agente:pedido.agente_mcp,usuario:a.usuario});
 f.tarefa=tarefaConfirmadaNanoMcp(r,f.produto);assert.equal(estado(f).mcp_agente_autorizado,a.dono);return f;
}
const reservar=async(f,a=A)=>{const r=await ok(a,reserva,alvo(f));assert.equal(r.ok,true);assert.equal(r.tarefa_id,f.tarefa);return r};
const semReserva=f=>{assert.equal(estado(f).tentativas,0);assert.equal(estado(f).status,'na_fila')};
const mudar=(f,campo,valor)=>sql('update public.produtos set '+id(campo)+'='+lit(valor)+' where id='+val(f.produto));
const contarPropostas=f=>Number(sql('select count(*) from public.produto_codigos where produto_id='+val(f.produto)));
function caso(id,nome,fn){test(id+' '+nome,async t=>{requestId=null;try{await fn();t.diagnostic('EVIDENCIA '+id+' assertions=ok'+(requestId?' request_id='+requestId:''))}catch(e){t.diagnostic('EVIDENCIA '+id+' assertions=falha'+(requestId?' request_id='+requestId:''));throw e}})}
before(async()=>{
 sql('insert into public.lojas(id,nome,slug) values ('+[L,'Loja A SIMULADA','nano-ci-a-'+L.slice(0,8)].map(val).join(',')+'),('+[L2,'Loja B SIMULADA','nano-ci-b-'+L2.slice(0,8)].map(val).join(',')+'); insert into public.usuarios_loja(loja_id,user_id,papel) values ('+[L,U,'lojista'].map(val).join(',')+'),('+[L2,U2,'lojista'].map(val).join(',')+')');
 const portas={
  mcpOnly:true,
  validarChave:async()=>null,
  validarOAuth:async(h,s)=>{const x=await db.rpc('oauth_validar_para_recurso',{p_token_hash:h,p_sal_hash:s,p_recurso:'conector-mcp'});if(x.error)throw Error('falha validação OAuth SQL');const v=x.data;if(!v)return null;return {chave_id:v.sessao_id,loja_id:v.loja_id,criada_por:v.usuario_id,nome:v.nome,via:'oauth',escopos:v.escopos.map(e=>e.replace('mcp:',''))}},
  limite:async()=>true,
  contexto:c=>({origem:'gateway_mcp',lojaId:c.loja_id,userId:c.criada_por,dados:dadosSupabase(db,c.loja_id),rpc:admin.rpc,admin,bling,agente:{nome:'Cliente CI SIMULADO'}}),
  registrar:l=>logs.push(JSON.parse(l))
 };
 server=createServer(async(req,res)=>{try{const chunks=[];for await(const ch of req)chunks.push(ch);const r=await tratarMcp({metodo:req.method,cabecalhos:{authorization:req.headers.authorization,origin:req.headers.origin},corpo:Buffer.concat(chunks).toString()},portas);res.writeHead(r.status,r.cabecalhos);res.end(r.corpo)}catch{res.writeHead(500,{'content-type':'application/json'});res.end('{"erro":"fixture local falhou"}')}});
 server.listen(0,'127.0.0.1');await once(server,'listening');url='http://127.0.0.1:'+server.address().port+'/mcp';
 globalThis.fetch=(input,init)=>{const u=new URL(input instanceof Request?input.url:input);if(u.href!==url){externas.push(u.origin);throw Error('Rede externa proibida no teste')}return originalFetch(input,init)};
 A=await emitir();B=await emitir();
});
afterEach(()=>{sql("update public.enriquecimento_tarefas set status='falhou',lease_por=null,lease_ate=null where loja_id in ("+val(L)+','+val(L2)+") and status='reivindicada'")});
after(async()=>{globalThis.fetch=originalFetch;if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}});

caso('H-E2E','OAuth real no SQL, tarefa, proposta, conclusão, histórico e request_id',async()=>{
 const init=await chamar(A,'initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'CI',version:'1'}});assert.equal(init.http,200);assert.equal(init.j.result.serverInfo.name,'conecta-ia-conector');
 const f=await fixture();
 const fila=await ok(A,'conecta__enriquecimento__pendentes',{modo:'pesquisa',limite:50});assert.ok(fila.some(x=>x.produto.id===f.produto&&x.tarefas.some(t=>t.id===f.tarefa)));
 const lease=await reservar(f);assert.equal(lease.tentativa,1);
 const r=await ok(A,propor,prop(f));assert.equal(r.status,'a_confirmar');
 const c=await ok(A,concluir,{tarefa_id:f.tarefa,tentativa:lease.tentativa,resultado:'propostas'});assert.equal(c.cadastro_homologado,false);assert.equal(c.status,'concluida');
 const h=raw.json('select to_jsonb(c) from public.produto_codigos c where produto_id='+val(f.produto));assert.equal(h.status,'a_confirmar');assert.equal(h.mcp_tarefa_id,f.tarefa);assert.equal(h.mcp_tentativa,1);assert.equal(h.mcp_agente,A.dono);assert.ok(h.fonte);
 assert.equal(estado(f).status,'concluida');assert.equal(sql('select publicado from public.produtos where id='+val(f.produto)),'f');
 assert.ok(Number(sql('select count(*) from public.agente_chamadas_ferramenta where pair_sessao_id='+val(A.id)))>=4);
 const novo=await renovar(A);assert.equal((await chamar(A,'ping')).http,401);assert.equal((await chamar(novo,'ping')).http,200);A=novo;
});
caso('S01','OAuth expirado',async()=>{const a=await emitir();sql('update public.pair_sessoes set expira_em=now()-interval \'1 second\' where id='+val(a.id));assert.equal((await chamar(a,'ping')).http,401)});
caso('S02','OAuth revogado',async()=>{const a=await emitir();await rpc('oauth_pair_revogar',{p_hash:hash(a.t),p_cliente_hash:a.cliente,p_sal_hash:hash(a.s)});assert.equal((await chamar(a,'ping')).http,401)});
caso('S03','somente leitura não propõe',async()=>{const a=await emitir(L,U,['mcp:leitura']);const f=await fixture();await negar(a,reserva,alvo(f),/escopo_insuficiente/);semReserva(f)});
caso('S04','agente errado não assume',async()=>{const f=await fixture();await negar(B,reserva,alvo(f),/credencial/);semReserva(f)});
caso('S05','outra loja',async()=>{const b=await emitir(L2,U2);const f=await fixture(b);await negar(A,reserva,alvo(f),/Tarefa específica/);semReserva(f)});
caso('S06','SKU divergente',async()=>{const f=await fixture();await negar(A,reserva,{...alvo(f),sku:'SIM-ERRADO'},/Identidade/);semReserva(f)});
caso('S07','tarefa incorreta',async()=>{const f=await fixture();await negar(A,reserva,{...alvo(f),tarefa_id:randomUUID()},/Tarefa específica/);semReserva(f)});
for(const [s,label,situacao] of [['S08','excluído','E'],['S09','inativo','I'],['S12','ausente','ausente']])caso(s,label,async()=>{const f=await fixture();mudar(f,'situacao',situacao);await negar(A,reserva,alvo(f),/Identidade/);semReserva(f)});
caso('S10','pausado',async()=>{const f=await fixture();sql('insert into public.produto_automacao(loja_id,produto_id,pausado) values ('+val(L)+','+val(f.produto)+',true)');await negar(A,reserva,alvo(f),/pausado|travado/);semReserva(f)});
caso('S11','SKU ativo duplicado',async()=>{const f=await fixture();assert.throws(()=>produtoNovo(L,f.sku),e=>/duplicate key|duplicad|unique constraint/i.test(String(e.stderr??e.message)));assert.equal(Number(sql("select count(*) from public.produtos where loja_id="+val(L)+" and situacao='A' and sku="+val(f.sku))),1);semReserva(f)});
caso('S13','trava operacional',async()=>{const f=await fixture();sql("insert into public.produto_travas(loja_id,produto_id,estado) values ("+val(L)+','+val(f.produto)+",'bloqueado')");await negar(A,reserva,alvo(f),/travado/);semReserva(f)});
caso('S14','tentativa inexistente ou vencida',async()=>{const f=await fixture();await reservar(f);await negar(A,propor,prop(f,2));sql("update public.enriquecimento_tarefas set lease_ate=now()-interval '1 second' where id="+val(f.tarefa));await negar(A,propor,prop(f));assert.equal(contarPropostas(f),0)});
caso('S15','concorrência real em conexões PostgreSQL distintas',async()=>{const f=await fixture();const claim=a=>execAsync('psql',[...psqlArgs,'-c','set role service_role; select public.mcp_reservar_tarefa_individual('+[L,a.dono,f.tarefa,f.produto,f.sku].map(val).join(',')+')'],{env:localEnv});const rr=await Promise.all([claim(A),claim(B)]);const [a,b]=rr.map(x=>JSON.parse(x.stdout.trim().split('\n').at(-1)));assert.equal(a.ok,true);assert.ok(b.erro);assert.equal(estado(f).tentativas,1);assert.equal(estado(f).lease_por,A.dono)});
caso('S16','sem fonte',async()=>{const f=await fixture();await reservar(f);await negar(A,propor,{...prop(f),fonte:''});assert.equal(contarPropostas(f),0)});
caso('S17','conclusão sem evidência',async()=>{const f=await fixture();await reservar(f);await negar(A,concluir,{tarefa_id:f.tarefa,tentativa:1,resultado:'propostas'},/Nenhuma proposta/);assert.equal(estado(f).status,'reivindicada')});
caso('S18','restrição comercial em catálogo, Bling, propostas e descoberta; administrativo preservado',async()=>{
 const f=await fixture();
 const blingId=sql('select bling_id from public.produtos where id='+val(f.produto));
 bling.semear(blingId,{codigo:f.sku,nome:'Peça SIMULADA',situacao:'A',preco:123.45,precoCusto:82.64,fornecedores:[{nome:'FORN-SINTETICO-18'}],estoque:{saldoVirtualTotal:7},marca:'Marca SIMULADA'});
 const proibido=o=>o&&typeof o==='object'&&Object.entries(o).some(([k,v])=>/^(preco|estoque|custo|fornecedor|precoCusto|precoCompra|fornecedores|saldoVirtualTotal|price|stock|supplier)$/i.test(k)||proibido(v));
 const r=await ok(A,'conecta__catalogo__ver',{sku:f.sku});
 const lista=await ok(A,'conecta__catalogo__listar',{busca:f.sku});
 const b=await ok(A,'bling__produtos__consultar',{sku:f.sku});
 assert.equal(r.sku,f.sku);assert.equal(lista.length,1);assert.equal(lista[0].sku,f.sku);assert.equal(b.produto.codigo,f.sku);
 for(const o of [r,lista,b]){assert.equal(!!proibido(o),false);assert.ok(!/FORN-SINTETICO-18|123\.45|82\.64/.test(JSON.stringify(o)))}
 const adminCtx={origem:'chat',lojaId:L,userId:U,dados:dadosSupabase(db,L),rpc:admin.rpc,admin,bling,agente:{nome:'Lojista SIMULADO'}};
 const interno=await despachar('conecta.catalogo.ver',{sku:f.sku},adminCtx);
 assert.equal(interno.ok,true);assert.equal(Number(interno.resultado.preco),123.45);assert.equal(Number(interno.resultado.estoque),7);
 const proposta=await despachar('bling.produtos.preparar_alteracao_preco',{sku:f.sku,preco_novo:150,motivo:'Ajuste da tabela de venda do mês'},adminCtx);
 assert.equal(proposta.ok,true,JSON.stringify(proposta));assert.ok(proposta.resultado.proposta_id);
 const pid=proposta.resultado.proposta_id;
 const p=await ok(A,'conecta__proposta__estado',{proposta_id:pid});assert.equal(p.id,pid);assert.ok(!('titulo' in p)&&!('itens' in p));assert.equal(!!proibido(p),false);
 const names=(await chamar(A,'tools/list')).j.result.tools.map(t=>t.name);
 for(const n of ['bling__produtos__preparar_alteracao_preco','bling__produtos__preparar_cadastro','engenharia__loja__condicoes','engenharia__loja__pecas_do_veiculo','engenharia__loja__filtros','conecta__publicacao__preparar','conhecimento__buscar']){
  assert.ok(!names.includes(n));await negar(A,n,{},/restricao_comercial_mcp/);
 }
 await negar(A,'conecta__proposta__criar',{titulo:'SIM',itens:[{operacao:'bling.produtos.alterar_preco',depois:{preco_venda:250},fontes:[{documento:'SIM'}]}]},/restricao_comercial_mcp/);
 await negar(A,'conecta__enriquecimento__propor',{sku:f.sku,campo:'espec:fornecedor',valor:'SIM',fonte:'documento'},/restricao_comercial_mcp/);
 assert.equal(Number(sql('select preco from public.produtos where id='+val(f.produto))),123.45);
 assert.equal(bling.recebidos.length,0);
 semReserva(f);
});
caso('S19','escrita no ERP recusada',async()=>{const f=await fixture();const antes=sql('select to_jsonb(p) from public.produtos p where id='+val(f.produto));await negar(A,'bling__produtos__alterar',{id:'123',corpo:{marca:'SIM'}});assert.equal(sql('select to_jsonb(p) from public.produtos p where id='+val(f.produto)),antes)});
caso('S20','aprovação/publicação não disponível',async()=>{const f=await fixture();await negar(A,'conecta__publicacao__publicar',{sku:f.sku});const lista=await chamar(A,'tools/list',{});assert.ok(!lista.j.result.tools.some(t=>/__aprovar$|__publicar$/.test(t.name)));assert.equal(sql('select publicado from public.produtos where id='+val(f.produto)),'f')});
caso('S21','perda do papel de lojista',async()=>{const a=await emitir(L2,U2);const f=await fixture(a);try{sql("update public.usuarios_loja set papel='editor' where loja_id="+val(L2)+' and user_id='+val(U2));assert.equal((await chamar(a,'ping')).http,401);semReserva(f)}finally{sql("update public.usuarios_loja set papel='lojista' where loja_id="+val(L2)+' and user_id='+val(U2))}});
caso('S22','identidade muda após reserva',async()=>{const f=await fixture();await reservar(f);mudar(f,'bling_id','987654321');await negar(A,propor,prop(f));assert.equal(contarPropostas(f),0)});
caso('S23','reconexão não transfere tarefa',async()=>{const f=await fixture();const n=await emitir();assert.equal(await verificarAgenteMcp(async()=>({data:[{agente:n.dono,nome:'Agente SIMULADO'}],error:null}),A.dono),false);const r=await enfileirarPluginMcp(db,L,[f.produto],{agente:n.dono,usuario:U});assert.equal(r.tarefas.length,0);assert.equal(r.ignoradas.length,1);assert.equal(estado(f).mcp_agente_autorizado,A.dono);await negar(n,reserva,alvo(f),/credencial/);semReserva(f)});
caso('S24','fluxo MCP não usa inferência interna',async()=>{const f=await fixture();const i=rpcs.length;const antes=sql('select coalesce(sum(tokens_mes),0) from public.loja_chaves_ia where loja_id='+val(L));await reservar(f);await ok(A,propor,prop(f));await ok(A,concluir,{tarefa_id:f.tarefa,tentativa:1,resultado:'propostas'});assert.deepEqual(externas,[]);assert.ok(!rpcs.slice(i).some(x=>/ia_registrar_uso|ia_chave_ativa/.test(x)));assert.equal(sql('select coalesce(sum(tokens_mes),0) from public.loja_chaves_ia where loja_id='+val(L)),antes)});
caso('S25','duas credenciais OAuth e dois produtos da mesma loja: somente uma reserva',async()=>{
 const f=await fixture(A),g=await fixture(B);
 const claim=(a,x)=>execAsync('psql',[...psqlArgs,'-c','set role service_role; select public.mcp_reservar_tarefa_individual('+[a.loja,a.dono,x.tarefa,x.produto,x.sku].map(val).join(',')+')'],{env:localEnv});
 const rr=(await Promise.all([claim(A,f),claim(B,g)])).map(x=>JSON.parse(x.stdout.trim().split('\n').at(-1)));
 assert.equal(rr.filter(x=>x.ok===true).length,1);assert.equal(rr.filter(x=>typeof x.erro==='string'&&/Loja possui outra reserva/.test(x.erro)).length,1);
 const winner=rr[0].ok?f:g,loser=rr[0].ok?g:f,w=rr[0].ok?A:B,l=rr[0].ok?B:A;
 assert.equal(estado(winner).tentativas,1);assert.equal(estado(winner).lease_por,w.dono);semReserva(loser);
 await negar(l,propor,prop(loser));assert.equal(contarPropostas(loser),0);
 const closed=await ok(w,concluir,{tarefa_id:winner.tarefa,tentativa:1,resultado:'bloqueado'});assert.equal(closed.status,'falhou');
 await reservar(loser,l);await negar(w,propor,prop(winner));assert.equal(contarPropostas(winner),0);
});
caso('S26','lojas diferentes podem ter executores isolados',async()=>{
 const b=await emitir(L2,U2),f=await fixture(A),g=await fixture(b);
 await reservar(f,A);await reservar(g,b);
 assert.equal(estado(f).lease_por,A.dono);assert.equal(estado(g).lease_por,b.dono);
 await negar(A,propor,prop(g));assert.equal(contarPropostas(g),0);
});
caso('S27','lease vencida e resposta atrasada não recuperam autoridade',async()=>{
 const f=await fixture(A),g=await fixture(B);await reservar(f,A);
 sql("update public.enriquecimento_tarefas set lease_ate=now()-interval '1 second' where id="+val(f.tarefa));
 await reservar(g,B);await negar(A,propor,prop(f));await negar(A,reserva,alvo(f),/Loja possui outra reserva/);
 assert.equal(estado(f).tentativas,1);assert.equal(contarPropostas(f),0);assert.equal(estado(g).lease_por,B.dono);
});

caso('S28','MCP_ONLY recusa propostas avulsas e rotas de mutação fora da reserva',async()=>{
 const f=await fixture(),g=produtoNovo(L);
 const lista=(await chamar(A,'tools/list')).j.result.tools.map(t=>t.name);
 assert.ok(lista.includes('conecta__codigo__propor'));assert.ok(!lista.includes('conecta__proposta__criar'));
 await negar(A,propor,{sku:g.sku,tipo:'oem',valor:'SIM-AVULSO',fonte:'Catálogo sintético CI',confianca:0.8},/mcp_only/);
 await negar(A,'conecta__proposta__criar',{},/mcp_only/);
 assert.equal(contarPropostas(g),0);semReserva(f);
 await reservar(f,A);await negar(A,propor,{...prop(f),confianca:undefined},/mcp_only/);assert.equal(contarPropostas(f),0);
});
