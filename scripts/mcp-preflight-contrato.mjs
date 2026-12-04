// Preflight local: lê a resposta autenticada de tools/list, nunca credenciais.
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";

const requirements = {
  "conecta__enriquecimento__reivindicar": {fields:["tarefa_id","produto_id","sku"],required:["tarefa_id","produto_id","sku"]},
  "conecta__enriquecimento__propor": {fields:["sku","tarefa_id","tentativa","campo","valor","fonte"],required:["sku","campo","valor","fonte"]},
  "conecta__codigo__propor": {fields:["sku","tarefa_id","tentativa"],required:["sku"]},
  "conecta__aplicacao__propor": {fields:["sku","tarefa_id","tentativa"],required:["sku"]},
  "conecta__enriquecimento__concluir": {fields:["tarefa_id","tentativa","resultado"],required:["tarefa_id","tentativa","resultado"]}
};
function check(payload) {
  const tools = payload?.result?.tools ?? payload?.tools;
  if (!Array.isArray(tools)) throw new Error("Resposta tools/list inválida ou incompleta; não iniciar missão.");
  if (payload?.result?.nextCursor || payload?.nextCursor) throw new Error("Reúna todas as páginas tools/list antes do preflight.");
  const ausentes=[], divergentes=[];
  for (const [name, rule] of Object.entries(requirements)) {
    const entries=tools.filter(t=>t?.name===name);
    if (entries.length===0) {ausentes.push(name);continue;}
    if (entries.length!==1) {divergentes.push({name,motivo:"nome duplicado"});continue;}
    const schema=entries[0].inputSchema;
    const props=schema?.properties ?? {};
    const required=Array.isArray(schema?.required)?schema.required:[];
    const campos=rule.fields.filter(k=>!Object.hasOwn(props,k)||props[k]?.type!==(k==="tentativa"?"integer":"string"));
    const obrigatorios=rule.required.filter(k=>!required.includes(k));
    if(schema?.type!=="object"||schema.additionalProperties!==false||campos.length||obrigatorios.length)
      divergentes.push({name,campos,obrigatorios,schemaFechado:schema?.type==="object"&&schema?.additionalProperties===false});
  }
  return {estado:divergentes.length?"contrato_divergente":ausentes.length?"capacidade_ausente":"contrato_compativel",ausentes,divergentes,autorizaExecucao:false};
}
function selfTest(){
  const tools=Object.entries(requirements).map(([name,r])=>({name,inputSchema:{type:"object",additionalProperties:false,properties:Object.fromEntries(r.fields.map(k=>[k,{type:k==="tentativa"?"integer":"string"}])),required:r.required}}));
  assert.equal(check({result:{tools}}).estado,"contrato_compativel");
  assert.equal(check({tools}).autorizaExecucao,false);
  const old=structuredClone(tools);old[0].inputSchema={type:"object",properties:{},required:[],additionalProperties:false};
  assert.equal(check({tools:old}).estado,"contrato_divergente");
  const missing=structuredClone(tools);delete missing[1].inputSchema.properties.tentativa;
  assert.equal(check({tools:missing}).estado,"contrato_divergente");
  assert.equal(check({tools:[]}).estado,"capacidade_ausente");
  assert.equal(check({tools:[...tools,tools[0]]}).estado,"contrato_divergente");
  assert.throws(()=>check({result:{tools,nextCursor:"pagina"}}));
  assert.throws(()=>check({error:{code:-32603}}));
  console.log("8 verificações sintéticas aprovadas; nenhuma autorização ou operação real.");
}
if(process.argv[2]==="--self-test") selfTest();
else {
  try {
    const result=check(JSON.parse(readFileSync(process.argv[2]??0,"utf8")));
    console.log(JSON.stringify(result,null,2));
    if(result.estado!=="contrato_compativel") process.exitCode=2;
  } catch(e) {console.error(e.message);process.exitCode=2;}
}
