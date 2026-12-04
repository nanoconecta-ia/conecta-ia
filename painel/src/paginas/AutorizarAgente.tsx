import {useEffect,useState} from 'react';
import {supabase} from '../supabase.ts';
import {ROTULOS_ESCOPO} from '../lib/pair.ts';
type Pedido={nome:string;redirect_uri:string;state:string;escopos:string[];offline:boolean;recurso?:string;lojas:{id:string;nome:string}[];duracao_min:number};
const DURACOES_PAIR: [number,string][] = [[5,'5 minutos'],[15,'15 minutos'],[30,'30 minutos'],[60,'1 hora']];
const DURACOES_MCP: [number,string][] = [...DURACOES_PAIR,[240,'4 horas'],[480,'8 horas'],[1440,'24 horas']];
const limiteDuracao=(p:Pedido,renovar:boolean)=>p.recurso==='conector-mcp'&&!renovar?Math.min(15,p.duracao_min):p.duracao_min;
// Indicação visual somente: a RPC continua verificando autenticação recente no servidor.
function precisaReconfirmar(token:string|undefined):boolean {
  if(!token)return false;
  try {
    const parte=token.split('.')[1];if(!parte)return false;
    const payload=JSON.parse(atob(parte.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(parte.length/4)*4,'=')));
    const amr=Array.isArray(payload.amr)?payload.amr:[];
    const ultima=Math.max(0,...amr.map((e:{timestamp?:number})=>Number(e?.timestamp)||0));
    return ultima<Math.floor(Date.now()/1000)-870;
  }catch{return false;}
}
export function AutorizarAgente({codigo}:{codigo:string}) {
  const [pedido,setPedido]=useState<Pedido|null>(null),[erro,setErro]=useState(''),[loja,setLoja]=useState('');
  const [escopos,setEscopos]=useState<string[]>([]),[duracao,setDuracao]=useState(15),[offline,setOffline]=useState(false),[ocupado,setOcupado]=useState(false),[reentrar,setReentrar]=useState(false),[senha,setSenha]=useState('');
  useEffect(()=>{let vivo=true;setPedido(null);setErro('');setReentrar(false);setSenha('');
    if(!/^[A-Za-z0-9_-]{43}$/.test(codigo)){setErro('Pedido de autorização inválido. Reinicie a conexão no cliente do agente.');return}
    void Promise.all([supabase.rpc('oauth_pair_detalhe',{p_codigo:codigo}),
      supabase.auth.getSession().then(({data})=>precisaReconfirmar(data.session?.access_token)).catch(()=>false)]).then(([{data,error},reconfirmar])=>{
      if(!vivo)return;if(error||!data){setErro('Pedido expirado ou indisponível. Reinicie a conexão no cliente do agente.');return}
      const d=data as Pedido;setPedido(d);setReentrar(reconfirmar);setEscopos(d.escopos);setOffline(d.recurso==='conector-mcp'?false:d.offline);setDuracao(Math.min(15,d.duracao_min));if(d.lojas.length===1)setLoja(d.lojas[0].id);
    }).catch(()=>{if(vivo)setErro('Não foi possível conferir o pedido. Reinicie a conexão no cliente do agente.');});return()=>{vivo=false};
  },[codigo]);
  async function decidir(aprovar:boolean){
    if(!pedido)return;setOcupado(true);setErro('');
    try {
    if(aprovar&&reentrar){
      const {data:identidade,error:erroIdentidade}=await supabase.auth.getUser();
      const atual=identidade.user;
      if(erroIdentidade||!atual?.email||!senha){setErro('Confirme sua identidade com a senha da sua conta.');return;}
      const {data:login,error:erroLogin}=await supabase.auth.signInWithPassword({email:atual.email,password:senha});
      setSenha('');
      if(erroLogin||login.user?.id!==atual.id){setErro('Não foi possível confirmar a identidade. Confira sua senha.');return;}
      setReentrar(false);
    }
    const {data,error}=aprovar?await supabase.rpc('oauth_pair_aprovar',{p_codigo:codigo,p_loja:loja,p_escopos:escopos,p_duracao:Math.min(duracao,limiteDuracao(pedido,offline)),p_offline:offline}):await supabase.rpc('pair_recusar',{p_codigo:codigo});
    if(error||data?.ok!==true){setOcupado(false);if(data?.motivo==='reconfirmacao_necessaria'){setReentrar(true);setErro('A sessão precisa de reconfirmação. Confirme sua identidade nesta tela para concluir o pedido.')}else setErro('Não foi possível concluir. O pedido pode ter expirado; nenhuma permissão adicional foi concedida.');return}
    if(aprovar&&(data.redirect_uri!==pedido.redirect_uri||data.state!==pedido.state)){setErro('O retorno não corresponde ao pedido original. Reinicie a conexão no cliente.');return;}
    const destino=new URL(pedido.redirect_uri);destino.searchParams.set('state',pedido.state);
    destino.searchParams.set(aprovar?'code':'error',aprovar?codigo:'access_denied');window.location.assign(destino.toString());
    }catch{setErro('Não foi possível concluir a autorização. Confira a conexão e o pedido antes de tentar novamente.');}finally{setOcupado(false);}
  }
  return <main className="entrar" style={{maxWidth:600}}>
    <h1>Autorizar agente</h1>
    <p>Escolha a empresa e as permissões que este agente poderá usar. A sessão pode ser revogada em Dispositivos.</p>
    {erro&&<p className="msg-erro" role="alert">{erro}</p>}
    {!pedido&&!erro&&<p role="status">Conferindo pedido…</p>}
    {pedido&&<>
      <div className="cartao"><h2>{pedido.nome}</h2><p>Retorno ao cliente: <strong style={{overflowWrap:'anywhere'}}>{new URL(pedido.redirect_uri).host}</strong></p><p>Verifique se reconhece este aplicativo. A conexão entrega acesso apenas à empresa e às ferramentas abaixo.</p></div>
      <p className="suave">Serviço autorizado: <strong>{pedido.recurso==='conector-mcp'?'Agente externo (MCP) — consulta e propostas':'Pareamento do agente'}</strong>. Nada é aprovado nem publicado sem a sua decisão.</p>
      <label>Empresa<select value={loja} onChange={e=>setLoja(e.target.value)} disabled={ocupado}><option value="">Selecione a empresa</option>{pedido.lojas.map(l=><option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
      {!pedido.lojas.length&&<p>Seu usuário não administra uma empresa disponível para este pedido.</p>}
      <fieldset disabled={ocupado}><legend>Permissões solicitadas</legend>{pedido.escopos.map(e=><label className="marcar" key={e}><input type="checkbox" checked={escopos.includes(e)} onChange={()=>setEscopos(v=>v.includes(e)?v.filter(x=>x!==e):[...v,e])}/>{ROTULOS_ESCOPO[e]??e}</label>)}</fieldset>
      <label>Duração da sessão<select value={duracao} onChange={e=>setDuracao(Number(e.target.value))} disabled={ocupado}>{(pedido.recurso==='conector-mcp'?DURACOES_MCP:DURACOES_PAIR).filter(([v])=>v<=limiteDuracao(pedido,offline)).map(([v,rotulo])=><option value={v} key={v}>{rotulo}</option>)}</select></label>
      {pedido.offline&&<label className="marcar"><input type="checkbox" checked={offline} disabled={ocupado} onChange={e=>{const renovar=e.target.checked;setOffline(renovar);setDuracao(d=>renovar&&pedido.recurso==='conector-mcp'?limiteDuracao(pedido,true):Math.min(d,limiteDuracao(pedido,renovar)));}}/>Permitir renovação do token somente dentro desse prazo.</label>}
      {pedido.recurso==='conector-mcp'&&pedido.offline&&<p className="suave" role="status">Este cliente oferece suporte à renovação. Você pode concedê-la explicitamente; o token continua temporário e o acesso pode ser revogado em Dispositivos. A renovação automática depende do cliente.</p>}
      {pedido.recurso==='conector-mcp'&&!pedido.offline&&<p className="suave" role="status">O cliente não solicitou renovação automática. Neste pedido, o acesso termina em até 15 minutos. Para uma conexão mais longa, o cliente precisa solicitar renovação.</p>}
      <p>O agente não recebe senha, JWT do sistema ou credencial Bling. Ele não aprova propostas nem grava produtos no ERP.</p>
      {reentrar&&<p className="suave" role="status">Para concluir em uma única confirmação, autentique-se novamente nesta mesma tela. O Porteiro mantém as permissões escolhidas.</p>}
      {reentrar&&<label>Confirme a senha da sua conta<input type="password" autoComplete="current-password" value={senha} disabled={ocupado} onChange={e=>setSenha(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&senha&&!ocupado)void decidir(true);}}/></label>}
      <button disabled={ocupado||!loja||!escopos.length||(reentrar&&!senha)} onClick={()=>void decidir(true)}>{reentrar?'Confirmar identidade e autorizar':'Autorizar acesso'}</button>
      <button className="sec" disabled={ocupado} onClick={()=>void decidir(false)}>Recusar</button>
    </>}
  </main>;
}
