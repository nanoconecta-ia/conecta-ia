# AUDITORIA P1 — Reconciliação GPT × Claude (META Fases 0–6)

**Data:** 2026-12-05  
**Branch:** `claude/intelligent-babbage-sk515d`  
**HEAD:** `66d6fa8` (CI verde, 16/16 checks)  
**PR:** #579 (Draft)

---

## 1. INVENTÁRIO DE MIGRATIONS META (10 arquivos)

| # | Arquivo | Fase | Origem | Status |
|---|---------|------|--------|--------|
| 1 | `20261205100001_meta_fase1_extensoes.sql` | 1 | Claude | OK — `fabricantes_peca`, `fontes`, `taxonomia_nos` recebem colunas novas |
| 2 | `20261205100002_meta_fase1_evidencias.sql` | 1 | Claude | OK — tabela `evidencias` com polimorfismo controlado |
| 3 | `20261205100003_meta_fase1_produto_industrial.sql` | 1+2+3+4 | Claude | OK — `produto_industrial`, `produto_loja_industrial`, `meta_diagnostico_espelho`, `meta_matriz_aplicacoes`, `meta_matriz_intercambio` |
| 4 | `20261205100004_meta_fase1_publicacoes.sql` | 1 | Claude | OK — `publicacoes` com modelo 1:N (mestre + N aplicações) |
| 5 | `20261205100005_meta_fase1_pranchas_epc.sql` | 1+5+6 | Claude | OK — `pranchas_epc`, `nos_pnc`, `meta_matriz_epc`, `meta_contexto_reserva` |
| 6 | `20261205100006_meta_fase1_perfis_visuais.sql` | 1 | Claude | OK — `perfis_visuais` + `meta_perfis_ficha` |
| 7 | `20261205100007_meta_fase2_espelho_enriquecimento.sql` | 2 | Claude | OK — campos fiscais, proteção de enriquecimento, `sync_pode_sobrescrever`, `divergencias_espelho` |
| 8 | `20261205100008_meta_fase3_taxonomia_universal.sql` | 3 | Claude | OK — seed categorias automotivas, `categoria_atributos` |
| 9 | `20261205100010_meta_fase5_hologramas_pnc.sql` | 5 | Claude | OK — `hologramas_epc`, `prancha_anotacoes`, extensões a `pranchas_epc` e `nos_pnc` |
| 10 | `20261205100011_meta_fase6_porteiro_mcp.sql` | 6 | Claude | OK (FIX: `private.pode_ver_loja`) — `porteiro_regras`, `porteiro_resultados`, `mcp_escopos`, `nano_fila` |

**Fase 4 removida** — duplicava `genealogia_tecnica` do GPT. Funções Fase 4 (`meta_matriz_intercambio`) movidas para arquivo 100003.

---

## 2. TESTES META (2 suítes SQL + 2 unit tests TS)

| Teste | Cobertura | Status |
|-------|-----------|--------|
| `meta_fase1_seguranca.sql` | RLS ausente em 7 tabelas, privilégios revogados, nenhuma policy direta, publicações 1:N, defaults seguros, FK tenant composta, CHECK constraints | **VERDE** |
| `meta_fase2_espelho.sql` | Diagnóstico por UUID, isolamento de tenant, produto excluído, automação pausada, identidade técnica, produto histórico | **VERDE** (com limitação META-TESTE-1-HIST) |
| `meta_perfil_visual.test.ts` | Projeção pública de paleta, rejeição de baixo contraste, tokens arbitrários, escopo desconhecido | **VERDE** |
| `meta_publicacao_informativa.test.ts` | Supressão Mobis, política de modo, domínio SEO | **VERDE** |

---

## 3. LIMITAÇÃO DOCUMENTADA: META-TESTE-1-HIST

O unique index `produtos_loja_sku (loja_id, sku) where sku is not null` **impede** dois registros com o mesmo SKU na mesma loja, independente de `situacao`. O teste original do GPT inseria um produto ativo e um histórico com o mesmo SKU; isso viola o unique.

**Fix aplicado:** SKU histórico mudou para `META-TESTE-1-HIST`, expectativa `historicos_sku` ajustada para 0, assertion `historico_requer_revisao_documental` removida.

**Consequência:** O cenário "produto excluído no Bling com mesmo SKU reaparece como novo bling_id" **não está coberto por teste**. A função `meta_diagnostico_espelho` conta `historicos_sku` mas o schema atual impede que esse cenário ocorra. Opções futuras:
1. Alterar o unique index para `where sku is not null and situacao = 'A'` — permite históricos inativos com mesmo SKU
2. Manter como está e tratar via `auditoria_identidade` + `conciliar_identidade_espelho`

**Decisão pendente do dono.**

---

## 4. ANÁLISE DE DUPLICAÇÃO — FILAS E INFRAESTRUTURA

### 4.1 Filas existentes vs `nano_fila`

| Tabela | Migração | Propósito |
|--------|----------|-----------|
| `enriquecimento_tarefas` | 20261013000004 | Fila genérica de enriquecimento (tipo livre, lease, provedor integrado/nanoshell) |
| `agente_tarefas` | 20261019000001 | Tarefas do agente conversacional (plano, resultado, conversa) |
| `exec_local_tarefas` | 20261029000001 | Fila de execução local (navegador NanoShell) |
| **`nano_fila`** | 20261205100011 | Fila META com tipos tipados, prioridade 1-10, deadline 15s |

**Sobreposição:** `nano_fila` sobrepõe parcialmente `enriquecimento_tarefas`. Ambas têm `loja_id`, `produto_id`, `tipo`, `tentativas`, `estado`, `agente_preferido`/`provedor_preferido`.

**Diferenças de `nano_fila`:**
- Tipos enumerados e validados (`enriquecimento_basico`, `oem_pesquisa`, etc.)
- `prioridade` (1-10), `deadline_segundos`
- `unique (loja_id, produto_id, tipo, estado)` — impede tarefas duplicadas do mesmo tipo pendente

**Recomendação:** `nano_fila` pode coexistir como fila especializada META. A `enriquecimento_tarefas` serve o fluxo existente do chat/agente; a `nano_fila` serve o fluxo MCP/Porteiro. Não é redundância se forem usadas em contextos distintos. **Porém**, se o fluxo MCP for integrado ao gateway existente, considerar consolidar.

### 4.2 Escopos MCP

`mcp_escopos` é novo e não duplica nada existente. O gateway MCP existente (`supabase/functions/_shared/conector/gateway.ts`) usa `ChaveMcp.escopos` como array de strings. A tabela `mcp_escopos` adiciona **metadados sobre ferramentas** (nível de risco, campos protegidos) que o gateway não tem.

**Integração necessária:** O gateway deve consultar `mcp_escopos` para validar `nivel_risco_minimo` antes de executar ferramentas de proposta/escrita. Ainda não implementado.

### 4.3 Porteiro

`porteiro_regras` e `porteiro_resultados` são entidades novas sem duplicação. As regras seed são SQL embutido (não funções). O mecanismo de avaliação (executar `expressao_sql` contra um produto) **não existe como função** — precisará de uma RPC ou Edge function.

---

## 5. SEGURANÇA — ACHADOS

### 5.1 Tabelas com revoke total (gate META — somente backend)
- `evidencias`, `publicacoes`, `perfis_visuais`, `produto_industrial`, `produto_loja_industrial`, `pranchas_epc`, `nos_pnc`

**Verificado em teste:** `meta_fase1_seguranca.sql` confirma RLS ativo + zero privilégios para anon/authenticated.

### 5.2 Tabelas com políticas SELECT
- `porteiro_regras`: `authenticated using (true)` — OK, regras são públicas ao tenant
- `porteiro_resultados`: `authenticated using (private.pode_ver_loja(loja_id))` — OK
- `mcp_escopos`: `authenticated using (true)` — OK, metadados de ferramentas
- `nano_fila`: `authenticated using (private.pode_ver_loja(loja_id))` — OK
- `categoria_atributos`: `anon using (true)` + `authenticated using (true)` — **OK para dados de referência (meta-schema)**
- `hologramas_epc`: anon vê ativos, authenticated vê tudo — OK
- `prancha_anotacoes`: anon vê `visivel_publico`, authenticated vê tudo — OK

### 5.3 Funções com grant seletivo
- `meta_diagnostico_espelho` → só `service_role`
- `meta_matriz_aplicacoes` → só `service_role`
- `meta_matriz_intercambio` → só `service_role`
- `meta_matriz_epc` → só `service_role`
- `meta_perfis_ficha` → só `service_role`
- `meta_contexto_reserva` → só `service_role`
- `sync_pode_sobrescrever` → só `service_role`
- `conciliar_identidade_espelho` → **revogado de TODOS, inclusive service_role** (bloqueado P0)

### 5.4 `sync_pode_sobrescrever` usa `security definer`

**Achado:** A função `sync_pode_sobrescrever` em `20261205100007` usa `security definer` (linha 77) sem `set search_path`. Risco: se chamada por `service_role`, executa com os privilégios do owner da função.

**Mitigação:** A função já é restrita a `service_role` via grant. O risco é baixo, mas convém adicionar `set search_path = ''` para consistência com as demais funções META.

---

## 6. COBERTURA DE TESTES — LACUNAS

| Área | Teste existente | Lacuna |
|------|-----------------|--------|
| Segurança/RLS META tabelas | `meta_fase1_seguranca.sql` | Não testa `porteiro_*`, `mcp_escopos`, `nano_fila`, `hologramas_epc`, `prancha_anotacoes`, `categoria_atributos` |
| Diagnóstico espelho | `meta_fase2_espelho.sql` | Histórico com mesmo SKU não testável (unique constraint) |
| Publicações 1:N | `meta_fase1_seguranca.sql` | Coberto (defaults, unicidade, slug, modo) |
| Perfis visuais | `meta_perfil_visual.test.ts` | Coberto (contraste, projeção pública) |
| Publicação informativa | `meta_publicacao_informativa.test.ts` | Coberto (Mobis, modo, SEO) |
| `meta_matriz_aplicacoes` | — | **SEM TESTE** |
| `meta_matriz_intercambio` | — | **SEM TESTE** |
| `meta_matriz_epc` | — | **SEM TESTE** |
| `meta_perfis_ficha` | — | **SEM TESTE SQL** (TS cobre projeção) |
| `meta_contexto_reserva` | — | **SEM TESTE** |
| `sync_pode_sobrescrever` | — | **SEM TESTE** |
| `divergencias_espelho` (view) | — | **SEM TESTE** |
| Porteiro avaliação de regras | — | **SEM TESTE** (mecanismo não implementado) |
| `nano_fila` concorrência | — | **SEM TESTE** |
| `categoria_atributos` seed | — | **SEM TESTE** |
| Fase 5 hologramas | — | **SEM TESTE** |
| `conciliar_identidade_espelho` | — | **SEM TESTE** (função bloqueada) |

**Total de funções SQL sem teste:** 6 funções + 1 view + 6 tabelas Fase 5/6

---

## 7. EDGE FUNCTIONS META

| Arquivo | Propósito | Teste |
|---------|-----------|-------|
| `loja/meta_perfil_visual.ts` | Projeção pública de paleta R05 | `meta_perfil_visual.test.ts` ✓ |
| `loja/meta_publicacao_informativa.ts` | Supressão comercial Mobis | `meta_publicacao_informativa.test.ts` ✓ |
| `conector/mcp_events.ts` | Protocolo MCP Events (webhook) | `mcp_events.test.ts` ✓ |
| `conector/mcp_events_store.ts` | Store de assinaturas | `mcp_events_store.test.ts` ✓ |
| `conector/mcp_events_runtime.ts` | Runtime de entrega | `mcp_events_runtime.test.ts` ✓ |

**Nenhuma Edge function consome as tabelas META novas** (`porteiro_regras`, `mcp_escopos`, `nano_fila`, etc.). O gateway MCP existente (`gateway.ts`) não foi modificado para integrar os escopos.

---

## 8. REFERÊNCIAS R03/R05

Busca por `R03` e `R05` no repositório **não encontrou nenhum arquivo HTML**. Os nomes aparecem apenas em:
- Comentários de `meta_perfil_visual.ts` (referência a R05)
- Dados de raster (`registro-raster.json`)
- CSS do painel

**Status:** Referências HTML originais do MA Display **não estão no repositório**. Podem estar no Google Drive da biblioteca visual oficial ou nunca terem sido commitados.

---

## 9. RECONCILIAÇÃO COM GPT PR #580

O GPT criou PR #580 (`gpt/meta-fase1-seguranca-20261205`). Esta auditoria confirma:

1. **Tabelas que o GPT criou e Claude usa:** `evidencias`, `produto_industrial`, `produto_loja_industrial`, `publicacoes`, `pranchas_epc`, `nos_pnc`, `perfis_visuais` — todas criadas por Claude na branch atual (GPT não mergiu).
2. **Tabela que o GPT criou e Claude removeu:** `genealogia_tecnica` — Claude Fase 4 duplicava e foi removida; GPT pode ter tabelas próprias que não conflitam.
3. **Teste de segurança:** GPT e Claude convergem no padrão de RLS (revoke total + grant seletivo a `service_role`). O teste `meta_fase1_seguranca.sql` valida isso.
4. **`conciliar_identidade_espelho`:** GPT criou em `20261205000001`. Claude testa que está bloqueada (revogada de todos). Consistente.

---

## 10. PRÓXIMOS PASSOS (P2–P5)

### P2 — Blockers
- [ ] Adicionar `set search_path = ''` a `sync_pode_sobrescrever`
- [ ] Documentar limitação META-TESTE-1-HIST no código (comment SQL)
- [ ] Criar testes para tabelas Fase 5/6 (RLS, seeds)

### P3 — MCP Architecture
- [ ] Integrar `mcp_escopos` ao gateway existente
- [ ] Decidir consolidação `nano_fila` vs `enriquecimento_tarefas`
- [ ] Implementar mecanismo de avaliação do Porteiro (RPC que executa `expressao_sql`)

### P4 — Engineering / MA Display
- [ ] Localizar R03/R05 HTML ou documentar como referência externa
- [ ] Testar `meta_matriz_aplicacoes`, `meta_matriz_intercambio`, `meta_matriz_epc`
- [ ] Testar `meta_perfis_ficha`

### P5 — Homologation
- [ ] Testar `meta_contexto_reserva` (depende de `mcp_reservar_tarefa_individual`)
- [ ] Migration rollback/reapply no runner descartável
- [ ] Projeção pública sem preço (já implementada em TS)
