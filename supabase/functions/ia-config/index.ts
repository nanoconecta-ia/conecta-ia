// Configuração das integrações de IA da loja (chave do provedor e plugins). POST { loja_id, acao, ... } com o login de quem
// ADMINISTRA a loja. Chaves e credenciais são cifradas no servidor e nunca voltam ao navegador. Toda mudança vai para a auditoria.
import { createClient } from "npm:@supabase/supabase-js@2";
import { cifrar, decifrar } from "../_shared/cripto.ts";
import { chaveiroPlataforma } from "../_shared/plataforma.ts";
import { conversar, IaErro, modoMcpOnly } from "../_shared/ia/claude.ts";
import { chaveFirecrawlValida, testarFirecrawl } from "../_shared/ia/firecrawl.ts";
import { permissaoAtivacaoPlugin, testarPlugin, urlPublicaSegura, type PluginRegistro } from "../_shared/ia/plugin.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const CAPACIDADES = ["consultar_bling", "enriquecer", "imagem", "taxonomia", "consultar_catalogo", "buscar_web"];
const TIPOS = ["mcp", "api", "llm", "plugin_pull"];
const RISCOS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const PROVEDORES = ["claude", "gemini", "compativel_openai", "openai", "openrouter_free"];
// Chat Completions com ferramentas exige reasoning_effort none nos GPT-6 abaixo.
const MODELOS_OPENAI_PILOTO = ["gpt-6-luna", "gpt-6-sol", "gpt-5.6-terra", "gpt-5.6-luna"] as const;
const URL_OPENAI = "https://api.openai.com/v1";
const URL_OPENROUTER = "https://openrouter.ai/api/v1";
// Modelos padrão conferem com a documentação pública na data do código; o lojista pode trocar. Compatível com OpenAI não tem padrão.
const MODELO_PADRAO: Record<string, string> = { claude: "claude-sonnet-5-5", gemini: "gemini-2.5-flash", openrouter_free: "openrouter/free", openai: "gpt-6-luna" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false },
  });
  const { data: u } = await usuario.auth.getUser();
  if (!u.user) return json({ erro: "Não autenticado." }, 401);

  const c = await req.json().catch(() => ({}));
  const lojaId = typeof c?.loja_id === "string" ? c.loja_id : "";
  const { data: adm } = await usuario.rpc("pode_administrar_loja", { p_loja_id: lojaId });
  if (adm !== true) return json({ erro: "Só o responsável da loja pode alterar as integrações de IA." }, 403);
  if (modoMcpOnly() && !["remover_chave", "remover_busca_imagem", "remover_busca_firecrawl", "desativar_plugin", "remover_plugin"].includes(c?.acao)) return json({ erro: "MCP_ONLY: configuração de provedores internos desativada.", codigo: "mcp_only" }, 403);

  const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: dentro } = await sb.rpc("limite_chamada", { p_chave: `ia-config:${lojaId}:${u.user.id}`, p_max: 40, p_janela_s: 3600 });
  if (dentro !== true) return json({ erro: "Muitas alterações seguidas. Aguarde um pouco." }, 429);
  const chaveiro = await chaveiroPlataforma(sb, (n) => Deno.env.get(n));
  if (!chaveiro) return json({ erro: "O servidor ainda não está pronto para guardar credenciais." }, 503);
  const auditar = (acao: string, depois: Record<string, unknown>) =>
    sb.from("auditoria").insert({ loja_id: lojaId, user_id: u.user.id, acao, tabela: "ia", depois });
  const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

  switch (c.acao) {
    case "salvar_chave": {
      const provedor = texto(c.provedor, 30);
      const chave = texto(c.chave, 400);
      const modelo = texto(c.modelo, 60) || MODELO_PADRAO[provedor] || "";
      const base = texto(c.base_url, 300);
      const limite = c.limite_mensal_tokens == null || c.limite_mensal_tokens === "" ? null : Number(c.limite_mensal_tokens);
      if (!PROVEDORES.includes(provedor)) return json({ erro: "Provedor não habilitado." }, 400);
      if (provedor === "openai" && !/^sk-[A-Za-z0-9_-]{16,}$/.test(chave)) return json({ erro: "Informe uma chave da API oficial da OpenAI (não a assinatura do ChatGPT)." }, 400);
      if (provedor === "openai" && !(MODELOS_OPENAI_PILOTO as readonly string[]).includes(modelo)) return json({ erro: "Modelo ainda não homologado para ferramentas pelo adaptador atual. Escolha GPT-6 Luna, GPT-6 Sol ou GPT-5.6 Terra/Luna." }, 400);
      if (provedor === "openrouter_free" && !/^sk-or-v1-[A-Za-z0-9_-]{15,}$/.test(chave)) return json({ erro: "Esta chave não é do OpenRouter (começa com sk-or-v1-). Nunca enviamos outra credencial para o OpenRouter." }, 400);
      if (chave.length < (provedor === "claude" ? 20 : 8) || /\s/.test(chave)) return json({ erro: "Confira a chave copiada (sem espaços)." }, 400);
      if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,79}$/.test(modelo)) return json({ erro: provedor === "compativel_openai" ? "Informe o nome do modelo (ex.: o Llama do seu provedor)." : "Nome de modelo inválido." }, 400);
      if (provedor === "compativel_openai" && !urlPublicaSegura(base)) return json({ erro: "Informe o endereço da API em https público, sem porta, usuário nem parâmetros (?...)." }, 400);
      if (limite !== null && (!Number.isInteger(limite) || limite < 1000)) return json({ erro: "O limite mensal deve ser um número de tokens (mínimo 1000) ou ficar vazio." }, 400);
      const { error } = await sb.rpc("ia_salvar_chave", { p_loja: lojaId, p_provedor: provedor, p_cifrada: await cifrar(chave, chaveiro), p_final: chave.slice(-4), p_modelo: modelo, p_limite: limite, p_base_url: provedor === "compativel_openai" ? base : null });
      if (error) return json({ erro: "Não foi possível salvar a chave." }, 500);
      await auditar("ia.chave_salva", { provedor, final: chave.slice(-4), modelo, limite, base_url: provedor === "compativel_openai" ? base : provedor === "openai" ? URL_OPENAI : undefined });
      return json({ ok: true });
    }
    case "testar_chave": {
      const provedor = texto(c.provedor, 30);
      if (!PROVEDORES.includes(provedor)) return json({ erro: "Provedor não habilitado." }, 400);
      const { data } = await sb.rpc("ia_chave_ativa", { p_loja: lojaId, p_provedor: provedor });
      const k = (data as { provedor: string; cifrada: string; modelo: string | null; base_url: string | null }[] | null)?.[0];
      if (!k) return json({ erro: "Nenhuma chave ativa para este provedor. Salve a chave primeiro." }, 409);
      try {
        const r = await conversar({ provedor: (provedor === "openrouter_free" || provedor === "openai" ? "compativel_openai" : provedor) as "claude" | "gemini" | "compativel_openai", baseUrl: provedor === "openai" ? URL_OPENAI : provedor === "openrouter_free" ? URL_OPENROUTER : k.base_url ?? undefined, chave: await decifrar(k.cifrada, chaveiro), modelo: k.modelo ?? MODELO_PADRAO[provedor] ?? "", sistema: "Responda apenas: ok", mensagens: [{ role: "user", content: "ping" }], ferramentas: [], executar: async () => null, maxTokens: 16 });
        await sb.rpc("ia_registrar_uso", { p_loja: lojaId, p_provedor: provedor, p_tokens: r.tokens });
        return json({ ok: true });
      } catch (e) {
        return json({ ok: false, erro: e instanceof IaErro ? e.message : "Não foi possível testar a chave." });
      }
    }
    case "remover_chave": {
      const provedor = texto(c.provedor, 30);
      if (!PROVEDORES.includes(provedor)) return json({ erro: "Provedor não habilitado." }, 400);
      await sb.rpc("ia_desativar_chave", { p_loja: lojaId, p_provedor: provedor });
      await auditar("ia.chave_removida", { provedor });
      return json({ ok: true });
    }
    case "definir_modo_free": {
      // Modo do provedor gratuito (OpenRouter), sem tocar na chave: desligado | manual (aparece na lista de modelos) | automatico (assume quando o provedor escolhido falha, só leitura).
      const modo = texto(c.modo, 12);
      if (!["desligado", "manual", "automatico"].includes(modo)) return json({ erro: "Modo inválido." }, 400);
      const { data: ok } = await sb.rpc("ia_definir_modo_free", { p_loja: lojaId, p_modo: modo });
      if (ok !== true) return json({ erro: "Salve a chave do OpenRouter antes de escolher o modo." }, 409);
      await auditar("ia.modo_free_definido", { modo });
      return json({ ok: true, modo });
    }
    case "definir_principal": {
      const provedor = texto(c.provedor, 30);
      const { data: ok } = await sb.rpc("ia_definir_principal", { p_loja: lojaId, p_provedor: provedor });
      if (ok !== true) return json({ erro: "Salve a chave deste provedor antes de torná-lo o principal." }, 409);
      await auditar("ia.principal_definido", { provedor });
      return json({ ok: true });
    }
    case "salvar_busca_imagem": {
      const chave = texto(c.chave, 200), cx = texto(c.cx, 60);
      if (chave.length < 10 || /\s/.test(chave)) return json({ erro: "Confira a chave de API do Google (sem espaços)." }, 400);
      if (!/^[0-9a-zA-Z:_-]{6,60}$/.test(cx)) return json({ erro: "Confira o mecanismo de busca (cx)." }, 400);
      const { error } = await sb.rpc("busca_imagem_salvar", { p_loja: lojaId, p_api_key_cifrada: await cifrar(chave, chaveiro), p_cx: cx });
      if (error) return json({ erro: "Não foi possível salvar." }, 500);
      await auditar("ia.busca_imagem_salva", { final: chave.slice(-4) });
      return json({ ok: true });
    }
    case "remover_busca_imagem": {
      await sb.rpc("busca_imagem_desativar", { p_loja: lojaId });
      await auditar("ia.busca_imagem_removida", {});
      return json({ ok: true });
    }
    case "salvar_busca_firecrawl": {
      // O sistema "reconhece" a chave: testa com uma busca mínima ANTES de guardar. Chave recusada pelo Firecrawl nunca é gravada.
      const chave = texto(c.chave, 250);
      const limite = c.limite_mensal === undefined || c.limite_mensal === null || c.limite_mensal === "" ? 300 : Number(c.limite_mensal);
      if (!chaveFirecrawlValida(chave)) return json({ erro: "Esta não parece uma chave do Firecrawl (começa com fc-, sem espaços). Copie de firecrawl.dev, em API Keys." }, 400);
      if (!Number.isInteger(limite) || limite < 10 || limite > 100000) return json({ erro: "O limite mensal de buscas deve ficar entre 10 e 100000." }, 400);
      const teste = await testarFirecrawl(chave);
      if (!teste.ok && teste.motivo === "credencial_invalida") return json({ erro: teste.erro, motivo: teste.motivo }, 400);
      const { error } = await sb.rpc("busca_firecrawl_salvar", { p_loja: lojaId, p_cifrada: await cifrar(chave, chaveiro), p_final: chave.slice(-4), p_limite: limite });
      if (error) return json({ erro: "Não foi possível salvar a chave." }, 500);
      await auditar("ia.busca_firecrawl_salva", { final: chave.slice(-4), limite_mensal: limite, reconhecida: teste.ok });
      return json(teste.ok ? { ok: true, reconhecida: true } : { ok: true, reconhecida: false, aviso: `Chave guardada, mas não deu para confirmar agora: ${teste.erro}` });
    }
    case "testar_busca_firecrawl": {
      const { data } = await sb.rpc("busca_firecrawl_ler", { p_loja: lojaId });
      const k = (data as { chave_cifrada: string }[] | null)?.[0];
      if (!k) return json({ erro: "Nenhuma chave do Firecrawl ativa. Cole a chave primeiro." }, 409);
      let chave = "";
      try { chave = await decifrar(k.chave_cifrada, chaveiro); } catch { return json({ erro: "Não foi possível abrir a chave guardada. Cole-a novamente." }, 409); }
      const teste = await testarFirecrawl(chave);
      if (teste.ok) await sb.rpc("busca_firecrawl_registrar", { p_loja: lojaId, p_buscas: 1 });
      await auditar("ia.busca_firecrawl_testada", { ok: teste.ok, motivo: teste.ok ? undefined : teste.motivo });
      return teste.ok ? json({ ok: true }) : json({ erro: teste.erro, motivo: teste.motivo }, 502);
    }
    case "remover_busca_firecrawl": {
      await sb.rpc("busca_firecrawl_desativar", { p_loja: lojaId });
      await auditar("ia.busca_firecrawl_removida", {});
      return json({ ok: true });
    }
    case "salvar_plugin": {
      const nome = texto(c.nome, 60), tipo = texto(c.tipo, 20), risco = texto(c.risco, 10) || "LOW";
      const endereco = texto(c.url, 300), credencial = texto(c.credencial, 600);
      const caps = Array.isArray(c.capacidades) ? c.capacidades.filter((x: unknown) => typeof x === "string") : [];
      if (nome.length < 2) return json({ erro: "Informe o nome do plugin." }, 400);
      if (!TIPOS.includes(tipo)) return json({ erro: "Tipo inválido." }, 400);
      if (!RISCOS.includes(risco)) return json({ erro: "Risco inválido." }, 400);
      if (caps.some((x: string) => !CAPACIDADES.includes(x))) return json({ erro: "Capacidade não reconhecida." }, 400);
      if ((tipo === "api" || endereco) && !urlPublicaSegura(endereco)) return json({ erro: "Use um endereço https público, sem porta, usuário nem parâmetros (?...)." }, 400);
      const { data: id, error } = await sb.rpc("plugin_salvar", { p_loja: lojaId, p_nome: nome, p_tipo: tipo, p_url: endereco || null, p_cifrada: credencial ? await cifrar(credencial, chaveiro) : null, p_capacidades: caps, p_risco: risco });
      if (error) return json({ erro: "Não foi possível salvar o plugin (nome repetido?)." }, 409);
      await auditar("ia.plugin_salvo", { plugin_id: id, nome, tipo, risco, capacidades: caps });
      return json({ ok: true, id });
    }
    case "testar_plugin":
    case "ativar_plugin":
    case "desativar_plugin":
    case "remover_plugin": {
      const id = texto(c.id, 40);
      const { data: p } = await usuario.from("loja_plugins").select("id, nome, tipo, url, capacidades, risco, ativo, ultimo_teste_ok").eq("id", id).eq("loja_id", lojaId).maybeSingle();
      if (!p) return json({ erro: "Plugin não encontrado." }, 404);
      if (c.acao === "remover_plugin") { await sb.rpc("plugin_remover", { p_loja: lojaId, p_id: id }); await auditar("ia.plugin_removido", { plugin_id: id, nome: p.nome }); return json({ ok: true }); }
      if (c.acao === "desativar_plugin") { await sb.rpc("plugin_definir_ativo", { p_loja: lojaId, p_id: id, p_ativo: false }); await auditar("ia.plugin_desativado", { plugin_id: id }); return json({ ok: true }); }
      if (c.acao === "ativar_plugin") {
        const avaliacao = permissaoAtivacaoPlugin(p as PluginRegistro & { ultimo_teste_ok: boolean | null });
        if (!avaliacao.permitido) return json({ erro: avaliacao.motivo }, 409);
        const { data: alterou, error: falha } = await sb.rpc("plugin_definir_ativo", { p_loja: lojaId, p_id: id, p_ativo: true });
        if (falha || alterou === false) return json({ erro: "Não foi possível ativar o plugin no servidor." }, 409);
        await auditar("ia.plugin_ativado", { plugin_id: id, nome: p.nome, risco: p.risco, tipo: p.tipo, capacidades: p.capacidades });
        return json({ ok: true });
      }
      const { data: cred } = await sb.rpc("plugin_credencial", { p_loja: lojaId, p_id: id });
      const r = await testarPlugin(p as PluginRegistro, typeof cred === "string" ? await decifrar(cred, chaveiro) : null);
      await sb.rpc("plugin_marcar_teste", { p_loja: lojaId, p_id: id, p_ok: r.ok });
      return json(r);
    }
    default: return json({ erro: "Ação desconhecida." }, 400);
  }
});
