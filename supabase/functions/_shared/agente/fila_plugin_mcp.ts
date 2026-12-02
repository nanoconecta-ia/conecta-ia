// Fila existente de enriquecimento; tarefas explicitamente pedidas pelo lojista ao plugin.
 // Não chama LLM, não usa QR/NanoShell, não altera cadastro ERP nem aprova dados.
export const TIPO_MCP = "mcp:cadastro";
export const ehTipoMcp = (tipo:string) => tipo===TIPO_MCP || tipo.startsWith(TIPO_MCP+":");
export const LEASE_MS = 30*60*1000;
export const MAX_TENTATIVAS = 3;
type Cliente = {from(tabela:string):any};
type Produto = {id:string;bling_id:string|null;sku:string|null;nome:string|null;situacao:string;taxonomia_no_id:string|null;sincronizado_em:string|null};
type Tarefa = {id:string;produto_id:string;tipo:string;provedor_preferido?:string;status:string;tentativas:number;lease_ate:string|null;lease_por:string|null;criado_em:string;mcp_agente_autorizado?:string|null};
const COLS = "id,produto_id,tipo,provedor_preferido,status,tentativas,lease_ate,lease_por,criado_em,mcp_agente_autorizado";
const PROD = "id,bling_id,sku,nome,situacao,taxonomia_no_id,sincronizado_em";
const abertas = (t:Tarefa)=>t.status==="na_fila"||t.status==="reivindicada";
const okProduto = (p:Produto|undefined)=>!!p&&p.situacao==="A"&&!!p.sku?.trim()&&!!p.bling_id;
function lista<T>(r:{data:unknown;error:unknown}):T[]{
 if(r.error||!Array.isArray(r.data))throw new Error("Fila MCP: leitura/gravação não confirmada.");
 return r.data as T[];
}
// Identidade determinística por produto e ciclo anterior: dois cliques concorrentes convergem
// no mesmo PK. Novo ciclo só depois de encerrar a tarefa anterior.
export async function idDoCiclo(loja:string,produto:string,anterior:string|null):Promise<string>{
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([TIPO_MCP,loja,produto,anterior]))));
 bytes[6]=(bytes[6]&15)|80;bytes[8]=(bytes[8]&63)|128;
 const h=[...bytes.slice(0,16)].map(v=>v.toString(16).padStart(2,"0")).join("");
 return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
}
export function donoMcp(c:{origem?:string;mcpChaveId?:string|null;pairSessaoId?:string|null}):string|null{
 if(c.origem!=="gateway_mcp")return null;
 // pairSessaoId, neste gateway, é a identidade autenticada OAuth; não é ponte QR.
 return c.mcpChaveId?"mcp:"+c.mcpChaveId:c.pairSessaoId?"oauth:"+c.pairSessaoId:null;
}
async function consultarProdutos(c:Cliente,loja:string,ids:string[]){
 const [p,a,t]=await Promise.all([
  c.from("produtos").select(PROD).eq("loja_id",loja).in("id",ids),
  c.from("produto_automacao").select("produto_id").eq("loja_id",loja).eq("pausado",true).in("produto_id",ids),
  c.from("produto_travas").select("produto_id,estado").eq("loja_id",loja).in("produto_id",ids),
 ]);
 const prods=new Map(lista<Produto>(p).map(v=>[v.id,v]));
 const pausados=new Set(lista<{produto_id:string}>(a).map(v=>v.produto_id));
 // Travas operacionais não são contornadas pelo clique. Pendente_aprovacao também espera decisão.
 const travados=new Set(lista<{produto_id:string;estado:string}>(t).filter(v=>v.estado!=="liberado_propostas").map(v=>v.produto_id));
 return {prods,pausados,travados};
}
export async function enfileirarPluginMcp(c:Cliente,loja:string,ids:string[],autorizacao?:{agente:string;usuario:string}){
 if(ids.length<1||ids.length>50||new Set(ids).size!==ids.length)throw new Error("Seleção inválida: 1 a 50 IDs distintos.");
 const {prods,pausados,travados}=await consultarProdutos(c,loja,ids);
 const antigas=lista<Tarefa>(await c.from("enriquecimento_tarefas").select(COLS).eq("loja_id",loja).in("produto_id",ids).order("criado_em",{ascending:false}).order("id").limit(1000));
 if(antigas.length>=1000)throw new Error("Histórico de tarefas truncado; divida o lote.");
 const vinculo=autorizacao?{mcp_agente_autorizado:autorizacao.agente,mcp_autorizado_por:autorizacao.usuario,mcp_autorizado_em:new Date().toISOString()}:{};
 const novas:({id:string;loja_id:string;produto_id:string;tipo:string;provedor_preferido:string}&typeof vinculo)[]=[];
 const ignoradas:{produto_id:string;motivo:string}[]=[];
 const jaExistentes:{produto_id:string;tarefa_id:string}[]=[];
 for(const id of ids){
  const p=prods.get(id);
  if(!okProduto(p)||pausados.has(id)||travados.has(id)){ignoradas.push({produto_id:id,motivo:!okProduto(p)?"identidade_ou_situacao":pausados.has(id)?"pausado":"travado"});continue;}
  const abertasProduto=antigas.filter(t=>t.produto_id===id&&abertas(t));
  if(abertasProduto.length){
   const m=abertasProduto.find(t=>ehTipoMcp(t.tipo));
   if(m){
    if(!autorizacao||m.mcp_agente_autorizado===autorizacao.agente)jaExistentes.push({produto_id:id,tarefa_id:m.id});
    else if(!m.mcp_agente_autorizado&&m.status==="na_fila"&&m.tentativas===0&&!m.lease_por&&!m.lease_ate){
     const r=lista<Tarefa>(await c.from("enriquecimento_tarefas").update(vinculo).eq("loja_id",loja).eq("id",m.id).eq("produto_id",id).eq("status","na_fila").eq("tentativas",0).is("lease_por",null).is("lease_ate",null).is("mcp_agente_autorizado",null).select(COLS));
     if(r.length===1)jaExistentes.push({produto_id:id,tarefa_id:m.id});else ignoradas.push({produto_id:id,motivo:"autorizacao_alterada"});
    }else ignoradas.push({produto_id:id,motivo:"tarefa_vinculada_a_outro_agente_ou_em_execucao"});
   }
   else if(abertasProduto.length===1 && abertasProduto[0].status==="na_fila" && abertasProduto[0].provedor_preferido==="integrado" && abertasProduto[0].tentativas===0 && !abertasProduto[0].lease_por && !abertasProduto[0].lease_ate && /^[a-z0-9-]{1,80}$/.test(abertasProduto[0].tipo)){
    // Redireciona somente uma tarefa selecionada, ainda nunca reivindicada.
    // Mantém PK, data e receita original no sufixo; compare-and-set impede roubar reserva.
    const antiga=abertasProduto[0];
    const novoTipo=TIPO_MCP+":"+antiga.tipo;
    const r=lista<Tarefa>(await c.from("enriquecimento_tarefas").update({tipo:novoTipo,provedor_preferido:"automatico",...vinculo})
      .eq("loja_id",loja).eq("id",antiga.id).eq("produto_id",id).eq("tipo",antiga.tipo)
      .eq("provedor_preferido","integrado").eq("status","na_fila").eq("tentativas",0)
      .is("lease_ate",null).is("lease_por",null).select(COLS));
    if(r.length===1)jaExistentes.push({produto_id:id,tarefa_id:antiga.id});
    else ignoradas.push({produto_id:id,motivo:"tarefa_alterada_recarregar"});
   }else ignoradas.push({produto_id:id,motivo:"outra_tarefa_aberta"});
   continue;
  }
  const anterior=antigas.find(t=>t.produto_id===id&&ehTipoMcp(t.tipo))?.id??null;
  novas.push({id:await idDoCiclo(loja,id,anterior),loja_id:loja,produto_id:id,tipo:TIPO_MCP,provedor_preferido:"automatico",...vinculo});
 }
 if(!novas.length)return {ok:true,criadas:0,tarefas:jaExistentes,ignoradas};
 const inseridas=lista<{id:string;produto_id:string}>(await c.from("enriquecimento_tarefas").upsert(novas,{onConflict:"id",ignoreDuplicates:true}).select("id,produto_id"));
 // Se outro clique ganhou o conflito, confirme que é exatamente a tarefa da mesma loja/produto.
 const lidas=lista<Tarefa>(await c.from("enriquecimento_tarefas").select(COLS).eq("loja_id",loja).like("tipo",TIPO_MCP+"%").in("id",novas.map(n=>n.id)));
 if(novas.some(n=>!lidas.some(t=>t.id===n.id&&t.produto_id===n.produto_id&&(!autorizacao||t.mcp_agente_autorizado===autorizacao.agente))))throw new Error("Enfileiramento não confirmado; confira antes de repetir.");
 return {ok:true,criadas:inseridas.length,tarefas:[...jaExistentes,...lidas.map(t=>({produto_id:t.produto_id,tarefa_id:t.id}))],ignoradas};
}
export function podeReservar(t:Tarefa,agora:Date):boolean{
 return ehTipoMcp(t.tipo)&&t.tentativas<MAX_TENTATIVAS&&(t.status==="na_fila"||t.status==="reivindicada"&&!!t.lease_ate&&Date.parse(t.lease_ate)<=agora.getTime());
}
export async function reivindicarPluginMcp(c:Cliente,loja:string,dono:string,agora=new Date()){
 // Apenas tarefa de clique explícito. Não consome tarefas do executor integrado.
 const vencidas=lista<Tarefa>(await c.from("enriquecimento_tarefas").select(COLS).eq("loja_id",loja).like("tipo",TIPO_MCP+"%").eq("status","reivindicada").lte("lease_ate",agora.toISOString()).gte("tentativas",MAX_TENTATIVAS).limit(50));
 for(const t of vencidas)lista(await c.from("enriquecimento_tarefas").update({status:"falhou",concluido_em:agora.toISOString(),lease_ate:null,lease_por:null}).eq("loja_id",loja).eq("id",t.id).eq("status","reivindicada").eq("tentativas",t.tentativas).lte("lease_ate",agora.toISOString()).select("id"));
 // Uma tarefa já entregue à mesma identidade retorna a reserva vigente: retry não consome outra.
 const atuais=lista<Tarefa>(await c.from("enriquecimento_tarefas").select(COLS).eq("loja_id",loja).like("tipo",TIPO_MCP+"%").eq("status","reivindicada").eq("lease_por",dono).gt("lease_ate",agora.toISOString()).order("criado_em").limit(1));
 const candidatas=atuais.length?atuais:lista<Tarefa>(await c.from("enriquecimento_tarefas").select(COLS).eq("loja_id",loja).like("tipo",TIPO_MCP+"%").or("status.eq.na_fila,and(status.eq.reivindicada,lease_ate.lte."+agora.toISOString()+")").lt("tentativas",MAX_TENTATIVAS).order("criado_em").order("id").limit(50));
 if(!candidatas.length)return {ok:true,vazio:true};
 const {prods,pausados,travados}=await consultarProdutos(c,loja,[...new Set(candidatas.map(t=>t.produto_id))]);
 for(const t of candidatas){
  const p=prods.get(t.produto_id);
  if(!okProduto(p)||pausados.has(t.produto_id)||travados.has(t.produto_id))continue;
  if(atuais.length)return {ok:true,vazio:false,tarefa_id:t.id,tipo:t.tipo,tentativa:t.tentativas,prazo_em:t.lease_ate,produto:p};
  if(!podeReservar(t,agora))continue;
  const prazo=new Date(agora.getTime()+LEASE_MS).toISOString();
  let q=c.from("enriquecimento_tarefas").update({status:"reivindicada",lease_por:dono,lease_ate:prazo,tentativas:t.tentativas+1})
    .eq("loja_id",loja).eq("id",t.id).like("tipo",TIPO_MCP+"%").eq("status",t.status).eq("tentativas",t.tentativas);
  if(t.status==="reivindicada")q=q.lte("lease_ate",agora.toISOString());
  const r=lista<Tarefa>(await q.select(COLS));
  if(!r.length)continue;
  return {ok:true,vazio:false,tarefa_id:t.id,tentativa:r[0].tentativas,prazo_em:prazo,produto:p,orientacao:"Conferir identidade no Bling, pesquisar fontes, registrar propostas pelos MCPs existentes. Nunca aprovar, alterar ERP, preço, estoque ou publicar. Encerrar com propostas registradas ou bloqueado."};
 }
 return {ok:true,vazio:true,aviso:"Nenhuma tarefa elegível no recorte; tarefas pausadas/travadas permanecem pendentes."};
}
export async function concluirPluginMcp(c:Cliente,loja:string,dono:string,o:{tarefa_id:string;tentativa:number;resultado:"propostas"|"bloqueado"},agora=new Date()){
 const ts=lista<Tarefa>(await c.from("enriquecimento_tarefas").select(COLS).eq("loja_id",loja).like("tipo",TIPO_MCP+"%").eq("id",o.tarefa_id).limit(1));
 const t=ts[0];
 if(!t||!ehTipoMcp(t.tipo)||t.status!=="reivindicada"||t.lease_por!==dono||t.tentativas!==o.tentativa||!t.lease_ate||Date.parse(t.lease_ate)<=agora.getTime())return {erro:"Reserva inexistente, vencida ou de outro agente."};
 let total=0;
 if(o.resultado==="propostas"){
  const {prods,pausados,travados}=await consultarProdutos(c,loja,[t.produto_id]);
  if(!okProduto(prods.get(t.produto_id))||pausados.has(t.produto_id)||travados.has(t.produto_id))return {erro:"Produto deixou de ser elegível. Informe bloqueado."};
  const inicio=new Date(Date.parse(t.lease_ate)-LEASE_MS).toISOString();
  // Confirma evidências persistidas no intervalo da reserva; texto da IA não é comprovante.
  for(const tabela of ["produto_enriquecimento","produto_codigos","produto_aplicacoes"]){
   const r=await c.from(tabela).select("id",{count:"exact",head:true}).eq("loja_id",loja).eq("produto_id",t.produto_id).eq("status","a_confirmar").not("fonte","is",null).gte("coletado_em",inicio);
   if(r.error||typeof r.count!=="number")throw new Error("Não foi possível comprovar as propostas gravadas.");
   total+=r.count;
  }
  if(!total)return {erro:"Nenhuma proposta nova com fonte comprovada na reserva. Tarefa não concluída."};
 }
 const estado=o.resultado==="propostas"?"concluida":"falhou";
 const r=lista<Tarefa>(await c.from("enriquecimento_tarefas").update({status:estado,concluido_em:agora.toISOString(),lease_ate:null,lease_por:null}).eq("loja_id",loja).eq("id",t.id).like("tipo",TIPO_MCP+"%").eq("status","reivindicada").eq("lease_por",dono).eq("tentativas",o.tentativa).gt("lease_ate",agora.toISOString()).select(COLS));
 if(r.length!==1)return {erro:"Reserva mudou; conclusão não confirmada."};
 return {ok:true,tarefa_id:t.id,status:estado,propostas_registradas:total,cadastro_homologado:false,aviso:"Pesquisa encerrada; propostas continuam a confirmar. Não equivale a cadastro completo nem publicação."};
}

/** Reserva dirigida: somente uma RPC transacional, sem fallback para a fila genérica. */
export async function reivindicarPluginMcpIndividual(c:{rpc(fn:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>},loja:string,dono:string,o:{tarefa_id:string;produto_id:string;sku:string}){
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(o.tarefa_id)||!uuid.test(o.produto_id)||typeof o.sku!=="string"||!o.sku.trim()||o.sku.length>80||!dono)return {erro:"Identificadores obrigatórios ou inválidos."};
 const r=await c.rpc("mcp_reservar_tarefa_individual",{p_loja:loja,p_dono:dono,p_tarefa:o.tarefa_id,p_produto:o.produto_id,p_sku:o.sku});
 if(r.error||!r.data||typeof r.data!=="object")throw new Error("Reserva individual não confirmada; consulte a fila.");
 return r.data;
}
