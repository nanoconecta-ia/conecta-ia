// Contrato candidato puro. Não é autorização de Storage/publicação.
export type PapelFonte="titulo"|"corpo"|"tecnico";
export type FonteVisualPublicavel={lojaId:string;ativoId:string;versaoLayout:string;sha256:string;papel:PapelFonte;peso:number;estilo:"normal"|"italic";estado:"rascunho"|"validado"|"revogado";licencaWeb:boolean;bytesValidados:boolean};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export function projetarFontesVisuais(lojaId:string,layoutPublicado:string|null,ativos:readonly FonteVisualPublicavel[]){
 if(!uuid(lojaId)||!uuid(layoutPublicado))return [];
 const vistos=new Set<string>();
 const saida:{ativoId:string;sha256:string;papel:PapelFonte;peso:number;estilo:"normal"|"italic"}[]=[];
 for(const a of ativos){
  if(a.lojaId!==lojaId||a.versaoLayout!==layoutPublicado||!uuid(a.ativoId)||!(/^[0-9a-f]{64}$/.test(a.sha256))||a.estado!=="validado"||a.licencaWeb!==true||a.bytesValidados!==true||!["titulo","corpo","tecnico"].includes(a.papel)||!Number.isInteger(a.peso)||a.peso<100||a.peso>900||!["normal","italic"].includes(a.estilo))continue;
  const chave=a.papel+":"+a.peso+":"+a.estilo;
  // Manifestações ambíguas não escolhem uma fonte arbitrariamente.
  if(vistos.has(chave))return [];
  vistos.add(chave);
  saida.push({ativoId:a.ativoId,sha256:a.sha256,papel:a.papel,peso:a.peso,estilo:a.estilo});
 }
 return saida;
}
// A relação de aplicação e a aprovação do perfil devem vir da projeção canônica,
// nunca de dados enviados pelo visitante ou de inferência de marca.
export function contextoVisualMontadora(p:{lojaId:string;produtoId:string;fabricante:string|null;montadoraId:string|null},perfis:readonly {lojaId:string;produtoId:string;montadoraId:string;aplicacaoAprovada:boolean;perfilPublicado:boolean;cor:string}[]){
 const correspondentes=perfis.filter(x=>x.lojaId===p.lojaId&&x.produtoId===p.produtoId&&x.montadoraId===p.montadoraId&&x.aplicacaoAprovada===true&&x.perfilPublicado===true&&/^#[0-9a-fA-F]{6}$/.test(x.cor));
 return {fabricante:p.fabricante,produtoId:p.produtoId,contexto:uuid(p.montadoraId)&&correspondentes.length===1?{montadoraId:p.montadoraId,cor:correspondentes[0].cor}:null};
}
