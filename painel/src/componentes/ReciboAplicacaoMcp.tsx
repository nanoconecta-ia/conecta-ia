import {useState} from "react";
import {supabase} from "../supabase.ts";
import {conferirReciboAplicacao,type IdentidadeRecibo} from "../lib/reciboAplicacaoMcp.ts";
export function ReciboAplicacaoMcp(i:IdentidadeRecibo){
 const [estado,setEstado]=useState<"fechado"|"carregando"|"indisponivel"|"aberto">("fechado");
 const [recibo,setRecibo]=useState<ReturnType<typeof conferirReciboAplicacao>>(null);
 async function abrir(){
  setEstado("carregando");setRecibo(null);
  try{
   const r=await supabase.from("agente_chamadas_ferramenta").select("loja_id,tarefa_id,ferramenta,decisao,entrada,saida")
    .eq("loja_id",i.lojaId).eq("tarefa_id",i.tarefaId).eq("ferramenta","conecta.aplicacao.evidencia")
    .eq("decisao","permitida").eq("saida->>aplicacao_id",i.aplicacaoId).limit(2);
   const v=r.error?null:conferirReciboAplicacao(r.data,i);
   setRecibo(v);setEstado(v?"aberto":"indisponivel");
  }catch{setEstado("indisponivel");}
 }
 return <div style={{overflowWrap:"anywhere",marginBottom:12}}>
  <button type="button" className="sec" disabled={estado==="carregando"} onClick={()=>estado==="aberto"?(setEstado("fechado"),setRecibo(null)):void abrir()}>
   {estado==="aberto"?"Fechar recibo documental":estado==="carregando"?"Consultando recibo…":"Consultar recibo documental"}
  </button>
  {estado==="indisponivel"&&<p role="status">Recibo não confirmado, ausente ou divergente. Não presumir evidência.</p>}
  {estado==="aberto"&&recibo&&<section aria-label="Recibo documental da aplicação">
   <p><strong>Proposta registrada; não é prova de homologação.</strong></p>
   <p>Versão: {recibo.versao??"Não informada"} · Mercado: {recibo.mercado??"Não informado"} · Regime: {recibo.regime??"Não informado"} · Tipo de ano: {recibo.tipoAno??"Não informado"}</p>
   <p>Fonte: {recibo.localizador??"Não informada"} · Data: {recibo.dataFonte??"Não informada"} · ID: {recibo.fonteId??"Não informado"}</p>
   <p>Confronto físico: {recibo.confronto??"Não confirmado"}</p>
   <p>Finalidade documental: {recibo.finalidade?[recibo.finalidade.estado,recibo.finalidade.canal,recibo.finalidade.categoria,recibo.finalidade.tipo].filter(Boolean).join(" · "):"Classificação não confirmada neste recibo"}</p>
   <p>Conteúdo da fonte não verificado; não comprova aplicação nem originalidade. Revisão humana necessária.</p>
  </section>}
 </div>;
}
