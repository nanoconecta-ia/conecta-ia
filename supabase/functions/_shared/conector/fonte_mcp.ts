// Validação estática: localizador aceitável não prova o conteúdo da fonte.
export function fonteMcpValida(v:unknown):boolean {
 if(typeof v!=="string")return false;
 const s=v.trim();if(s.length<8||s.length>600||/[\u0000-\u001f\u007f]/.test(s))return false;
 if(/^\/\//.test(s)||/(?:^|[^0-9])(?:\d{1,3}\.){3}\d{1,3}(?:[^0-9]|$)/.test(s))return false;
 if(!/https?:|:\/\/|www\./i.test(s))return !/(?:vertexaisearch|google\.com\/url|bing\.com\/ck|localhost|mercadolivre\.com\.br|bit\.ly|tinyurl\.com|\bt\.co\b)/i.test(s);
 if(!/^https:\/\/[A-Za-z0-9.-]+(?:\/[^\s\\]*)?$/i.test(s))return false;
 try{
  const u=new URL(s),h=u.hostname.toLowerCase();
  if(!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(h)||h.includes("..")||u.username||u.password||u.port)return false;
  if(/(?:^|\.)(localhost|local|internal|lan|test|invalid|onion)$/.test(h))return false;
  if(/(?:^|\.)(vertexaisearch\.cloud\.google\.com|bit\.ly|tinyurl\.com|t\.co|mercadolivre\.com\.br|mercadolibre\.com|googleadservices\.com|amzn\.to|shopee\.com\.br|amazon\.com\.br)$/.test(h))return false;
  if(/(?:^|\.)google\.[a-z.]+$/.test(h)&&/^\/(?:url|search)(?:[/?#]|$)/i.test(u.pathname))return false;
  if(/(?:^|\.)bing\.com$/.test(h)&&/^\/(?:ck|search)(?:[/?#]|$)/i.test(u.pathname))return false;
  if(/%(?:2f|5c|3a|40|00)/i.test(s)||/[?&](?:token|access_token|signature|key|api_key|url|redirect|target)=/i.test(s))return false;
  return true;
 }catch{return false;}
}
