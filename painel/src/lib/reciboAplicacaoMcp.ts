// Leitura de recibo privado existente. A classificação não comprova conteúdo nem homologação.
export type IdentidadeRecibo={lojaId:string;aplicacaoId:string;produtoId:string;tarefaId:string;tentativa:number};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Obj:null;
const texto=(v:unknown)=>typeof v==="string"&&v.trim()?v:null;
export function conferirReciboAplicacao(linhas:unknown,i:IdentidadeRecibo){
 if(!Array.isArray(linhas)||linhas.length!==1)return null;
 const r=obj(linhas[0]),e=obj(r?.entrada),s=obj(r?.saida);
 if(!r||!e||!s||r.loja_id!==i.lojaId||r.tarefa_id!==i.tarefaId||r.ferramenta!=="conecta.aplicacao.evidencia"||r.decisao!=="permitida"||
 e.produto_id!==i.produtoId||e.tentativa!==i.tentativa||s.aplicacao_id!==i.aplicacaoId||s.status!=="a_confirmar"||s.aprovacao_automatica!==false||s.fonte_conteudo_verificado!==false)return null;
 const f=obj(s.finalidade_fonte);
 const finalidade=f&&f.fonte_id===e.fonte_id&&f.prova_aplicacao===false&&f.homologada===false&&f.conteudo_verificado===false?{
  estado:texto(f.estado),canal:texto(f.canal),categoria:texto(f.categoria),tipo:texto(f.tipo_registrado)
 }:null;
 return {fonteId:texto(e.fonte_id),localizador:texto(e.localizador),versao:texto(e.versao),mercado:texto(e.mercado),regime:texto(e.regime),tipoAno:texto(e.tipo_ano),dataFonte:texto(e.fonte_data),confronto:texto(s.confronto_fisico),finalidade};
}
