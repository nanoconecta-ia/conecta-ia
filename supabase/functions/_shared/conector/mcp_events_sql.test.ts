// Apenas banco local descartável. O candidato SQL é testado dentro de uma transação revertida.
// Não aplica migração nem altera produção.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {criarPsql} from "./psql_cliente.testutil.ts";
const banco=process.env.CONECTOR_TEST_DB;
const local= !process.env.PGHOST || ["localhost","127.0.0.1","::1"].includes(process.env.PGHOST);
const skip=!local||!banco||!/^(t_[a-z0-9_]+|ci_tudo)$/.test(banco)?"requer banco local descartável t_* ou ci_tudo":false;
test("SQL candidato: outbox atômica, isolamento, revogação e grants", {skip},()=>{
 const db=criarPsql(banco!);
 const candidato=readFileSync(new URL("../../../../docs/conector-ia/MCP_EVENTS_ENRIQUECIMENTO_SQL_CANDIDATO.sql",import.meta.url),"utf8");
 const inicio=candidato.indexOf("-- Atomicidade:");
 assert.ok(inicio>=0);
 // Armazenamento já é uma migration versionada; instalar apenas o gatilho candidato dentro do rollback.
 const sql=candidato.slice(inicio).replace(/^commit;$/m,"");
 const l1="f91d0000-0000-0000-0000-000000000001",l2="f91d0000-0000-0000-0000-000000000002",u="f91d0000-0000-0000-0000-000000000003",k="f91d0000-0000-0000-0000-000000000004",p="f91d0000-0000-0000-0000-000000000005",t="f91d0000-0000-0000-0000-000000000006",old="f91d0000-0000-0000-0000-000000000007",t2="f91d0000-0000-0000-0000-000000000008";
 const r=db.sql(`begin;
 ${sql}
 insert into public.lojas(id,nome,slug,ativa) values ('${l1}','MCP teste A','mcp-events-teste-a',true),('${l2}','MCP teste B','mcp-events-teste-b',true);
 insert into public.usuarios_loja(loja_id,user_id,papel) values ('${l1}','${u}','lojista');
 insert into public.loja_mcp_chaves(id,loja_id,nome,hash_chave,escopos,criada_por,expira_em)
 values ('${k}','${l1}','MCP teste',repeat('d',64),array['leitura','propor'],'${u}',now()+interval '1 hour');
 insert into public.produtos(id,loja_id,bling_id,sku,nome,situacao,publicado) values ('${p}','${l1}','9999999','TESTE-MCP-EVENTO','Peça teste','A',false);
 set local role service_role;
 do $$ begin
 if not public.mcp_eventos_autorizado('${l1}','${u}','mcp:${k}') then raise exception 'autorização falhou';end if;
 if public.mcp_eventos_autorizado('${l2}','${u}','mcp:${k}') then raise exception 'isolamento falhou';end if;
 end $$;
 insert into public.mcp_eventos_assinaturas(id,loja_id,usuario_id,credencial,revisao,cifrado,criada_em,expira_em)
 values ('sub_'||repeat('a',64),'${l1}','${u}','mcp:${k}',gen_random_uuid(),repeat('x',64),now()-interval '1 minute',now()+interval '1 hour');
 insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,provedor_preferido) values
 ('${t}','${l1}','${p}','mcp:cadastro','automatico'),
 ('${old}','${l1}','${p}','bomba-oleo','integrado');
 do $$ begin
 if (select count(*) from public.mcp_eventos_entregas where loja_id='${l1}')<>1 then raise exception 'inserção não atômica';end if;
 end $$;
 update public.enriquecimento_tarefas set tipo='mcp:cadastro:bomba-oleo' where id='${old}';
 update public.enriquecimento_tarefas set status='reivindicada' where id='${t}';
 do $$ begin
 if (select count(*) from public.mcp_eventos_entregas where loja_id='${l1}')<>2 then raise exception 'duplicata ou redirecionamento perdido';end if;
 end $$;
 update public.loja_mcp_chaves set revogada_em=now() where id='${k}';
 insert into public.enriquecimento_tarefas(id,loja_id,produto_id,tipo,provedor_preferido) values ('${t2}','${l1}','${p}','mcp:cadastro','automatico');
 do $$ begin
 if (select count(*) from public.mcp_eventos_entregas where loja_id='${l1}')<>2 then raise exception 'notificou após revogar';end if;
 if has_table_privilege('authenticated','public.mcp_eventos_assinaturas','SELECT') or has_table_privilege('anon','public.mcp_eventos_assinaturas','SELECT') then raise exception 'segredo acessível';end if;
 if has_function_privilege('authenticated','public.mcp_eventos_autorizado(uuid,uuid,text)','EXECUTE') then raise exception 'RPC acessível';end if;
 end $$;
 select 'ok_mcp_events';rollback;`);
 assert.equal(r,"ok_mcp_events");
});
