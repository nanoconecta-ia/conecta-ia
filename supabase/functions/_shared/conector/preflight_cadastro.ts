// Preflight servidor: somente leitura, sobre item aprovado pelo RPC existente.
// Não libera escrita, não altera identidade, não consome tentativa e não aceita fatos de revisão do agente.
import type { PortaBling } from "./porta_bling.ts";
import type { ClienteDados } from "./dados.ts";
import type { ItemExecucao } from "./executor.ts";
import { CAMPOS_CADASTRAIS_PILOTO } from "./cadastro_controlado.ts";
import { antesIntacto, montarCorpoProduto } from "./bling_campos.ts";
import { verificarGtin } from "../pacote_cadastro/contrato.ts";

const idValido = (v: unknown): v is string => typeof v==="string" && /^[1-9]\d{0,19}$/.test(v);
const camposPermitidos = new Set<string>(CAMPOS_CADASTRAIS_PILOTO);
export async function preflightCadastro(bling: PortaBling | undefined, dados: ClienteDados, lojaId: string, item: ItemExecucao) {
  const bloqueios: string[] = [];
  const resultado = () => ({ item_id:item.item_id, bling_id:item.alvo, pronto_para_revisao:bloqueios.length===0, escrita_liberada:false, bloqueios });
  const falha = (msg:string) => { bloqueios.push(msg); return resultado(); };
  if(!bling||bling.simulado) return falha("Leitura real do Bling indisponível.");
  if(item.operacao!=="bling.produtos.alterar"||!idValido(item.alvo)||!item.produto_id) return falha("Operação ou identidade fora do cadastro controlado.");
  const chaves=Object.keys(item.depois??{}).sort();
  if(!chaves.length||JSON.stringify(chaves)!==JSON.stringify([...(item.campos??[])].sort())||chaves.some(k=>!camposPermitidos.has(k))||montarCorpoProduto(item.depois).erros.length) return falha("Campos fora da lista cadastral ou inconsistentes.");
  if(JSON.stringify(chaves)!==JSON.stringify(Object.keys(item.antes??{}).sort())) return falha("Snapshot anterior incompleto.");
  try {
    const {data:espelho,error}=await dados.from("produtos").select("id,loja_id,bling_id,sku,situacao").eq("loja_id",lojaId).eq("id",item.produto_id).maybeSingle();
    if(error||!espelho||espelho.loja_id!==lojaId||String(espelho.id)!==item.produto_id||String(espelho.bling_id)!==item.alvo||espelho.situacao!=="A"||typeof espelho.sku!=="string"||!espelho.sku) return falha("Espelho não corresponde ao ID ativo na mesma loja.");
    // criterio=5 não é prova de inclusão dos excluídos na API real.
    const exatos:any[]=[];
    for(const [criterio,situacao] of [[2,"A"],[3,"I"],[4,"E"]] as const){
      const consulta=await bling.ler("bling.produtos.consultar",{sku:espelho.sku,criterio});
      const lista=(consulta.corpo as any)?.data;
      if(consulta.status!==200||!Array.isArray(lista)||lista.length>=100) return falha("Busca de históricos incompleta.");
      for(const p of lista){
        if(p?.codigo!==espelho.sku||p.situacao!==situacao) return falha("Listagem por estado inconsistente.");
        exatos.push(p);
      }
    }
    if(!exatos.length||exatos.length>20) return falha("Conjunto de históricos inconclusivo.");
    const ids=new Set<string>(),gtins=new Set<string>();
    let ativos=0,alvoLido=false;
    for(const p of exatos){
      const id=String(p?.id??"");
      if(!idValido(id)||ids.has(id)) return falha("ID de histórico inválido ou repetido.");
      ids.add(id);
      const r=await bling.ler("bling.produtos.confirmar",{id});
      const x=(r.corpo as any)?.data;
      if(r.status!==200||!x||String(x.id)!==id||x.codigo!==espelho.sku||x.situacao!==p.situacao) return falha("Detalhe de histórico inconclusivo.");
      if(x.situacao==="A") ativos++;
      if(id===item.alvo){
        alvoLido=true;
        if(x.situacao!=="A") bloqueios.push("Alvo deixou de estar ativo.");
        if(!antesIntacto(item.antes,x)) bloqueios.push("Cadastro mudou desde a aprovação.");
      } else if(x.estoque?.saldoVirtualTotal!==0) bloqueios.push("Histórico com saldo não conciliado ou desconhecido.");
      if(x.gtin){if(typeof x.gtin!=="string"||!verificarGtin(x.gtin)) bloqueios.push("GTIN histórico inválido.");else gtins.add(x.gtin);}
    }
    if(!alvoLido||ativos!==1) bloqueios.push("Identidade ativa ambígua ou ausente.");
    if(item.depois.gtin!==undefined){
      if(typeof item.depois.gtin!=="string"||!verificarGtin(item.depois.gtin)) bloqueios.push("GTIN proposto inválido.");
      else gtins.add(item.depois.gtin);
    }
    if(gtins.size>1) bloqueios.push("GTINs conflitantes.");
    if(gtins.size>10) return falha("Muitos GTINs para auditar.");
    for(const gtin of gtins){
      const r=await bling.ler("bling.produtos.consultar_ativos",{gtin});
      const rows=(r.corpo as any)?.data;
      if(r.status!==200||!Array.isArray(rows)||rows.length>=100) return falha("Busca por GTIN inconclusiva.");
      if(rows.some((p:any)=>String(p?.id??"")!==item.alvo)) bloqueios.push("Outro ativo encontrado pelo GTIN.");
    }
    return resultado();
  }catch{return falha("Falha na conferência em tempo real.");}
}
