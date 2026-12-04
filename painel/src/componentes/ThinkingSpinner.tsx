import {useEffect,useState} from "react";
import "./ThinkingSpinner.css";

const FRAMES=["·","✢","✳","✶","✻","✽"] as const;
/** Montado somente enquanto uma operação real está em andamento.
 * O texto vem do chamador; o relógio nunca inventa uma etapa técnica.
 */
export function ThinkingSpinner({texto}:{texto:string}){
 const [frame,setFrame]=useState(0);
 useEffect(()=>{
  const media=window.matchMedia("(prefers-reduced-motion: reduce)");
  let timer:ReturnType<typeof setInterval>|undefined;
  const atualizar=()=>{if(timer!==undefined)clearInterval(timer);timer=undefined;
    if(media.matches){setFrame(0);return;}
    timer=setInterval(()=>setFrame(f=>(f+1)%FRAMES.length),120);
  };
  atualizar();media.addEventListener("change",atualizar);
  return()=>{if(timer!==undefined)clearInterval(timer);media.removeEventListener("change",atualizar);};
 },[]);
 return <span className="ma-thinking" data-ma-execucao="ativa">
   <span className="ma-thinking-frame" aria-hidden="true">{FRAMES[frame]}</span>
   <span className="ma-thinking-texto">{texto}</span>
 </span>;
}