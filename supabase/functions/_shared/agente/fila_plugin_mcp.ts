// Fila existente de enriquecimento; tarefas explicitamente pedidas pelo lojista ao plugin.
 // Não chama LLM, não usa QR/NanoShell, não altera cadastro ERP nem aprova dados.
export const TIPO_MCP = "mcp:cadastro";
export const ehTipoMcp = (tipo:string) => tipo===TIPO_MCP || tipo.startsWith(TIPO_MCP+":");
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
export async function enfileirarPluginMcp(c:Cliente,loja:string,ids:string[],autorizacao:{agente:string;usuario:string}){
 if(ids.length<1||ids.length>50||new Set(ids).size!==ids.length)throw new Error("Seleção inválida: 1 a 50 IDs distintos.");
 if(!autorizacao?.agente||!autorizacao?.usuario)throw new Error("Autorização individual obrigatória.");
 const {prods,pausados,travados}=await consultarProdutos(c,loja,ids);
 const antigas=lista<Tarefa>(await c.from("enriquecimento_tarefas").select(COLS).eq("loja_id",loja).in("produto_id",ids).order("criado_em",{ascending:false}).order("id").limit(1000));
 if(antigas.length>=1000)throw new Error("Histórico de tarefas truncado; divida o lote.");
 const vinculo={mcp_agente_autorizado:autorizacao.agente,mcp_autorizado_por:autorizacao.usuario,mcp_autorizado_em:new Date().toISOString()};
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
    if(m.mcp_agente_autorizado===autorizacao.agente)jaExistentes.push({produto_id:id,tarefa_id:m.id});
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
 if(novas.some(n=>!lidas.some(t=>t.id===n.id&&t.produto_id===n.produto_id&&t.mcp_agente_autorizado===autorizacao.agente)))throw new Error("Enfileiramento não confirmado; confira antes de repetir.");
 return {ok:true,criadas:inseridas.length,tarefas:[...jaExistentes,...lidas.map(t=>({produto_id:t.produto_id,tarefa_id:t.id}))],ignoradas};
}
/** Conclusão atômica: somente evidência vinculada à tentativa vigente. */
export async function concluirPluginMcp(c:{rpc(fn:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>},loja:string,dono:string,o:{tarefa_id:string;tentativa:number;resultado:"propostas"|"bloqueado"}){
 const r=await c.rpc("mcp_concluir_reserva",{p_loja:loja,p_dono:dono,p_tarefa:o.tarefa_id,p_tentativa:o.tentativa,p_resultado:o.resultado});
 if(r.error||!r.data||typeof r.data!=="object")throw new Error("Conclusão não confirmada; consulte a fila.");
 return r.data;
}

/** Mantém os validadores e RPCs existentes. Somente as três escritas de dados
 * técnicos/logísticos passam pela RPC que associa evidência à reserva. */
export function adminPropostaMcp(admin:import("../ia/escrita.ts").AdminRpc,loja:string,dono:string|null,e:Record<string,unknown>,exigirReserva=false,escopoAntesDeEfeito?:"imagem:url"|"midia:foto"|"midia:banner"):import("../ia/escrita.ts").AdminRpc{
 if(!exigirReserva && !dono && e.tarefa_id==null && e.tentativa==null)return admin;
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const falha=(erro:string)=>({id:null,erro});
 // Fixar parâmetros da chamada, sem ler campos mutáveis do payload na escrita.
 const tarefa=e.tarefa_id,tentativa=e.tentativa,produtoPedido=e.produto_id,blingPedido=e.bling_id;
 let identidade:{id:string;sku:string;bling:string;contratoAplicacao:boolean}|null=null;
 return {
  from:t=>admin.from(t),
  contratoAplicacaoEstruturada:()=>identidade?.contratoAplicacao===true,
  async resolverProdutoReservado(l,sku){
   identidade=null;
   if(l!==loja||!dono||typeof tarefa!=="string"||!uuid.test(tarefa)||typeof tentativa!=="number"||!Number.isInteger(tentativa)||tentativa<1||tentativa>3)
    return falha("Proposta MCP exige tarefa e tentativa autorizadas.");
   try{
    const {data:t,error}=await admin.from("enriquecimento_tarefas")
      .select("id,produto_id,mcp_sku_reservado,mcp_bling_id_reservado")
      .eq("loja_id",loja).eq("id",tarefa).eq("mcp_agente_autorizado",dono)
      .eq("lease_por",dono).eq("status","reivindicada").eq("tentativas",tentativa).maybeSingle();
    if(error||!t||t.id!==tarefa||!uuid.test(t.produto_id??"")||t.mcp_sku_reservado!==sku||typeof t.mcp_bling_id_reservado!=="string"||!t.mcp_bling_id_reservado.trim()
      ||(produtoPedido!=null&&produtoPedido!==t.produto_id)||(blingPedido!=null&&String(blingPedido)!==t.mcp_bling_id_reservado))
      return falha("Identidade da reserva não confirmada.");
    // A RPC canônica verifica prazo, credencial, consentimento, loja, pausa,
    // trava e snapshot Bling. Tentativa não nula nunca cria/renova reserva.
    const r=await admin.rpc("mcp_reservar_tarefa_individual",{p_loja:loja,p_dono:dono,p_tarefa:tarefa,p_produto:t.produto_id,p_sku:sku,p_tentativa:tentativa,p_encerrar_bloqueado:false});
    const p=r.data?.produto;
    if(r.error||r.data?.ok!==true||r.data?.tarefa_id!==tarefa||r.data?.tentativa!==tentativa||p?.id!==t.produto_id||p?.sku!==sku||p?.situacao!=="A"||String(p?.bling_id)!==t.mcp_bling_id_reservado)
     return falha("Reserva, identidade ou autorização indisponível; proposta não enviada.");
    // Escopo devolvido pela RPC autenticada, jamais pelo payload. Falha fechada antes de I/O externo.
    if(escopoAntesDeEfeito&&(!Array.isArray(r.data?.campos_autorizados)||!r.data.campos_autorizados.includes(escopoAntesDeEfeito)))return falha("Campo de mídia não autorizado pela concessão.");
    identidade={id:p.id,sku,bling:t.mcp_bling_id_reservado,contratoAplicacao:r.data?.contrato_aplicacao==="meta-c2-recibo-v1"};
    return {id:p.id};
   }catch{return falha("Identidade da reserva indisponível; proposta não enviada.");}
  },
  rpc:async(fn,args)=>{
   if(!dono||!identidade||args.p_loja!==loja||args.p_produto!==identidade.id||!["enriquecimento_propor","codigo_propor","aplicacao_propor","imagem_propor","bula_propor","midia_privada_propor"].includes(fn))return {data:null,error:{message:"Proposta fora do fluxo MCP autorizado."}};
   if(fn==="aplicacao_propor"){
    const estruturada=["p_fonte_id","p_mercado","p_tipo_codigo","p_versao"].some(k=>Object.prototype.hasOwnProperty.call(args,k));
    if(estruturada!==identidade.contratoAplicacao)
     return {data:null,error:{message:"Contrato de aplicação incompatível com a reserva; nenhuma proposta enviada."}};
   }
   // A gravação revalida a MESMA reserva e o snapshot físico sob locks no banco.
   const r=await admin.rpc("mcp_propor_reserva",{p_loja:loja,p_dono:dono,p_tarefa:tarefa,p_tentativa:tentativa,p_operacao:fn==="aplicacao_propor"&&identidade.contratoAplicacao?"aplicacao_propor_meta_c2":fn,p_args:{...args,p_bling_id:identidade.bling,p_sku:identidade.sku}});
   return r.error||r.data?.ok!==true?{data:r.error?null:r.data,error:r.error??{message:r.data?.erro??"Proposta não confirmada."}}:r;
  }
 };
}

/** Reserva dirigida: somente uma RPC transacional, sem fallback para a fila genérica. */
export async function reivindicarPluginMcpIndividual(c:{rpc(fn:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>},loja:string,dono:string,o:{tarefa_id:string;produto_id:string;sku:string}){
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(o.tarefa_id)||!uuid.test(o.produto_id)||typeof o.sku!=="string"||!o.sku.trim()||o.sku.length>80||!dono)return {erro:"Identificadores obrigatórios ou inválidos."};
 const r=await c.rpc("mcp_reservar_tarefa_individual",{p_loja:loja,p_dono:dono,p_tarefa:o.tarefa_id,p_produto:o.produto_id,p_sku:o.sku});
 if(r.error||!r.data||typeof r.data!=="object")throw new Error("Reserva individual não confirmada; consulte a fila.");
 return r.data;
}
