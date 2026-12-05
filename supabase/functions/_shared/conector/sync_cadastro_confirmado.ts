// Sincronização dirigida de campos cadastrais de uma operação confirmada.
// O chamador autenticado obtém item e estado do banco; nunca aceita valores do corpo do cliente.
// Não cria produtos, não altera SKU/ID, não publica, não muda fiscal, preço, estoque ou histórico.
import type { ClienteDados } from "./dados.ts";
import type { PortaBling } from "./porta_bling.ts";
import type { ItemExecucao } from "./executor.ts";
import { montarCorpoProduto, divergencias } from "./bling_campos.ts";
import { CAMPOS_CADASTRAIS_PILOTO } from "./cadastro_controlado.ts";
import { mapearProduto } from "../bling_sync.ts";

const permitidos = new Set<string>(CAMPOS_CADASTRAIS_PILOTO);
const normalizar=(v:unknown)=>typeof v==="string"?v.trim():v;
// A porta opcional é exclusivamente do servidor e preserva o CAS de campos aprovados.
export type EscritaCadastroCAS=(antes:Record<string,unknown>,patch:Record<string,unknown>)=>Promise<boolean>;
export async function sincronizarEspelhoCadastro(bling:PortaBling|undefined,db:ClienteDados,lojaId:string,item:ItemExecucao,estado:string,escritaProtegida?:EscritaCadastroCAS){
  let gravado=false;
  const falha=(motivo:string)=>({sincronizado:false,espelho_gravado:gravado,publicacao_liberada:false,motivo});
  if(estado!=="confirmada"||item.operacao!=="bling.produtos.alterar"||!item.produto_id||!item.alvo||!/^\d{1,20}$/.test(item.alvo)||!bling||bling.simulado)return falha("Operação cadastral confirmada e leitura real obrigatórias.");
  const id=Number(item.alvo);
  if(!Number.isSafeInteger(id)||id<=0)return falha("ID Bling inválido.");
  const campos=Object.keys(item.depois??{}).sort();
  if(!campos.length||campos.some(k=>!permitidos.has(k))||JSON.stringify(campos)!==JSON.stringify([...(item.campos??[])].sort()))return falha("Campos não permitidos.");
  const m=montarCorpoProduto(item.depois);
  if(m.erros.length)return falha("Dados da operação inválidos.");
  try{
    const colunas=["id","loja_id","bling_id","sku","situacao","sincronizado_em",...campos].join(",");
    const consultar=()=>db.from("produtos").select(colunas).eq("loja_id",lojaId).eq("id",item.produto_id).eq("bling_id",item.alvo).maybeSingle();
    const {data:antes,error}=await consultar();
    if(error||!antes||antes.loja_id!==lojaId||String(antes.id)!==item.produto_id||String(antes.bling_id)!==item.alvo||antes.situacao!=="A"||!antes.sku)return falha("Identidade do espelho não conciliada.");
    const ler=async()=>{
      const r=await bling.ler("bling.produtos.confirmar",{id:item.alvo!});
      const d=(r.corpo as any)?.data;
      return r.status===200&&d&&String(d.id)===item.alvo&&d.situacao==="A"&&d.codigo===antes.sku&&divergencias(m.corpo,d).length===0?d:null;
    };
    const d=await ler();
    if(!d)return falha("Bling não confirma identidade ativa e valores da operação.");
    const linha=mapearProduto(lojaId,{id,codigo:antes.sku},d,new Date().toISOString()) as unknown as Record<string,unknown>;
    const patch=Object.fromEntries(campos.map(k=>[k,linha[k]]));
    if(campos.some(k=>patch[k]===null||patch[k]===undefined||String(normalizar(patch[k]))!==String(normalizar(item.depois[k]))))return falha("Mapeamento do espelho diverge dos valores confirmados.");
    const igual=(x:any)=>x&&x.loja_id===lojaId&&String(x.id)===item.produto_id&&String(x.bling_id)===item.alvo&&x.sku===antes.sku&&x.situacao==="A"&&campos.every(k=>String(normalizar(x[k]))===String(normalizar(patch[k])));
    if(!igual(antes)){
      // CAS por identidade, estado, SKU e snapshot dos campos; não sobrescreve atualização concorrente.
      if(escritaProtegida){
        if(!await escritaProtegida(antes,patch))return falha("Reserva, identidade ou snapshot não confirmados.");
        gravado=true;
      }else{
        let q=db.from("produtos").update(patch).eq("loja_id",lojaId).eq("id",item.produto_id).eq("bling_id",item.alvo).eq("sku",antes.sku).eq("situacao","A");
        for(const k of ["sincronizado_em",...campos])q=antes[k]==null?q.is(k,null):q.eq(k,antes[k]);
        const {data:atual,error:e}=await q.select(colunas).maybeSingle();
        if(e||!atual)return falha("Espelho mudou durante sincronização ou escrita não confirmada.");
        gravado=true;
        if(!igual(atual))return falha("Valores gravados divergentes.");
      }
    }
    const {data:depois,error:ef}=await consultar();
    if(ef||!igual(depois)||!await ler())return falha("Conferência final ERP/espelho divergente; revisar sem repetir às cegas.");
    return {sincronizado:true,espelho_gravado:gravado,publicacao_liberada:false,campos};
  }catch{return falha("Falha de leitura ou sincronização; conferir estado antes de repetir.");}
}
