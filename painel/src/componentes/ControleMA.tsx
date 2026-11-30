import { Icone } from "./Icone.tsx";

/** Apresentação funcional compartilhada pelo painel e pela vitrine Mobis. O rótulo acessível pertence ao controle pai. */
export function ControleMA({nome}:{nome:string}){
 return <span className="ma-controle-glifo" data-ma-controle={nome} aria-hidden="true"><Icone nome={nome} tamanho={22}/></span>;
}
