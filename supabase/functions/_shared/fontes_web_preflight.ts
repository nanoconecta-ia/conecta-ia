// Triagem conservadora do derivado WOFF2, não sanitização OpenType.
 // Referência: https://www.w3.org/TR/WOFF2/#woff20Header
 // Nunca usa nome/MIME declarado como prova, nem declara bytesValidados/licencaWeb.
export const LIMITE_FONTE_WEB=5*1024*1024;
const LIMITE_SFNT=16*1024*1024;
export type TriagemFonte={ok:true;estado:"cabecalho_compativel";bytes:number;sfntBytes:number;tabelas:number}|{ok:false;erro:string};
export function triarFonteWeb(bytes:Uint8Array):TriagemFonte{
 const negar=(erro:string):TriagemFonte=>({ok:false,erro});
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<51||bytes.byteLength>LIMITE_FONTE_WEB)return negar("tamanho_fora_do_limite");
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const n=bytes.byteLength;
 if(d.getUint32(0)!==0x774f4632)return negar("assinatura_woff2_invalida");
 if(![0x00010000,0x4f54544f].includes(d.getUint32(4)))return negar("sfnt_nao_suportado");
 if(d.getUint32(8)!==n||d.getUint16(14)!==0)return negar("cabecalho_inconsistente");
 const tabelas=d.getUint16(12),sfnt=d.getUint32(16),comprimido=d.getUint32(20);
 if(tabelas<1||tabelas>128||sfnt<12+16*tabelas||sfnt>LIMITE_SFNT||comprimido<1||48+2*tabelas+comprimido>n)return negar("limites_estruturais");
 // Política do piloto: derivado web sem metadados XML nem bloco privado.
 // Arquivos originais são preservados em quarentena, não modificados aqui.
 if([28,32,36,40,44].some(offset=>d.getUint32(offset)!==0))return negar("blocos_opcionais_nao_permitidos");
 return {ok:true,estado:"cabecalho_compativel",bytes:n,sfntBytes:sfnt,tabelas};
}
