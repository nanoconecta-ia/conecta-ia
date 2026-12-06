# AUDITORIA COMPLETA — Migrações META (11 arquivos)

**Branch:** `claude/intelligent-babbage-sk515d`  
**Último commit CI verde:** `66d6fa8`  
**Data:** 2026-12-05  
**Auditor:** Claude Code (sessão continuidade)

---

## 1. INVENTÁRIO DE ENTIDADES

### Fase 0 — Conciliação de identidade (`20261205000001`)
| Entidade | Tabela/Função | Autor | Status |
|---|---|---|---|
| Auditoria de identidade | `auditoria_identidade` | GPT | Completa, RLS OK |
| Conciliação atômica | `conciliar_identidade_espelho()` | GPT | **REVOGADA de todos os roles** (P0 — candidata, não pronta) |

**Achados:**
- **Segurança forte:** RPC revogada de public, anon, authenticated E service_role. Função não executável por ninguém até fluxo autorizado.
- FK composta `(produto_id, loja_id)` → produtos com `ON DELETE RESTRICT` — impede deleção acidental.
- Validação robusta: bling_id deve ser numérico 1-20 dígitos, motivo ≥10 chars.
- **TODO P0 (já documentado):** Não integrar ao gateway nem permitir reativação automática até substituir pelo fluxo do Porteiro.

### Fase 1 — Extensões (`20261205100001`)
| Coluna adicionada | Tabela existente | Autor | Status |
|---|---|---|---|
| `alias_normalizado`, `ativos_visuais`, `licenca_uso` | `fabricantes_peca` | Claude | OK |
| `hash_conteudo`, `trecho_permitido`, `confianca_estimada`, `campo_suportado` | `fontes` | Claude | OK |
| `icone`, `campos_obrigatorios` | `taxonomia_nos` | Claude | OK |

**Achados:** Extensões incrementais com `IF NOT EXISTS`, não destrutivas. DOWN comentado.

### Fase 1 — Evidências (`20261205100002`)
| Entidade | Tabela | Autor | Status |
|---|---|---|---|
| Evidências polimórficas | `evidencias` | Claude | Completa |

**Achados:**
- **Segurança forte:** `REVOKE ALL` de public/anon/authenticated. Sem policies = zero acesso direto.
- Polimorfismo via `tipo_relacionamento` com check constraint (8 tipos válidos).
- Índice parcial em `status = 'confirmada'`.
- `grant select to service_role` concedido na fase 5 (não aqui) — correto.

### Fase 1 — Produto industrial (`20261205100003`)
| Entidade | Tabela/Função | Autor | Status |
|---|---|---|---|
| Produto industrial | `produto_industrial` | GPT | Completa |
| Vínculo loja↔industrial | `produto_loja_industrial` | GPT | Completa |
| `meta_diagnostico_espelho()` | Função | GPT | Completa, testada |
| `meta_matriz_aplicacoes()` | Função | GPT | Completa |
| `meta_matriz_intercambio()` | Função | GPT | Completa |

**Achados:**
- **Segurança forte:** Ambas tabelas com `REVOKE ALL`. Funções: `REVOKE ALL` + `GRANT EXECUTE TO service_role`.
- `meta_diagnostico_espelho` retorna `escrita_liberada=false` sempre — diagnóstico somente leitura.
- `meta_matriz_aplicacoes` valida motor+versão+mercado cruzado; não propaga equivalências.
- `meta_matriz_intercambio` não resolve transitivamente o grafo — correto por contrato.
- FK composta `(produto_id, loja_id)` em `produto_loja_industrial`.
- **Dependência:** `versao_motor` (da genealogia_tecnica `20261015000001`) — existe.
- **Dependência:** `produto_automacao` (da `20261019000018`) — existe.
- **Dependência:** `peca_especificacoes` (da genealogia_tecnica) — existe.

### Fase 1 — Publicações (`20261205100004`)
| Entidade | Tabela | Autor | Status |
|---|---|---|---|
| Publicações editoriais | `publicacoes` | GPT | Completa |

**Achados:**
- Enum `estado_publicacao` com 6 estados.
- Modelo 1:N correto: ficha mestre (unique por `loja_id,produto_id` onde `aplicacao_id IS NULL`) + N aplicações editoriais.
- FK composta `(produto_id, loja_id)`.
- Slug validado por regex: `^[a-z0-9][a-z0-9-]*[a-z0-9]$`, 3-200 chars.
- `noindex = true` por padrão — correto (nada indexado sem aprovação).
- `modo = 'catalogo_informativo'` por padrão — correto (sem oferta comercial por padrão).
- **Segurança forte:** `REVOKE ALL`. Trigger `toca_atualizado_em()` confirmado existente.
- **Dependência:** `produto_imagens` (FK para `imagem_id`) — existe.

### Fase 1 — Pranchas EPC e Nós PNC (`20261205100005`)
| Entidade | Tabela/Função | Autor | Status |
|---|---|---|---|
| Validador polígono | `private.meta_poligono_normalizado()` | GPT | Completa |
| Pranchas EPC | `pranchas_epc` | GPT | Completa |
| Nós PNC | `nos_pnc` | GPT | Completa |
| `meta_matriz_epc()` | Função | GPT | Completa |
| `meta_contexto_reserva()` | Função | GPT | Completa |

**Achados:**
- Polígono normalizado [0,1], 3-64 vértices, sem repetição, área ≠ 0.
- `nos_pnc.status = 'aprovado'` exige `aplicacao_id`, `oem_peca_id`, `evidencia_id` e `fonte_id` — gate completo.
- `pranchas_epc.status = 'aprovado'` exige `versao_id`, `fonte_id`, `catalogo_codigo`, `prancha_codigo`.
- `meta_matriz_epc` não exporta URLs nem arquivos — correto.
- `meta_contexto_reserva` valida reserva via `mcp_reservar_tarefa_individual` existente, depois cruza diagnóstico+matrizes.
- **Segurança forte:** Todas com `REVOKE ALL`. `service_role` only.
- **Dependência:** `mcp_reservar_tarefa_individual` (da `20261202014500`) — existe.

### Fase 1 — Perfis visuais (`20261205100006`)
| Entidade | Tabela/Função | Autor | Status |
|---|---|---|---|
| Perfis visuais | `perfis_visuais` | GPT | Completa |
| `meta_perfis_ficha()` | Função | GPT | Completa |

**Achados:**
- Tokens de cor JSON validados: `accent`, `deep`, `soft` devem ser `#RRGGBB`.
- `aprovado` exige `aprovado_por`, `aprovado_em` e `contraste_validado` — gate completo.
- `fallback_loja` só para `escopo_tipo='loja'`.
- `meta_perfis_ficha` só retorna cores de perfis onde o aprovador é `lojista` em `usuarios_loja` — correto.
- **Segurança forte:** `REVOKE ALL` na tabela, `service_role` only na função.
- **Dependência:** `produto_aplicacoes` (da `20261014000002`) — existe.

### Fase 2 — Espelho e enriquecimento (`20261205100007`)
| Entidade | Tabela/View/Função | Autor | Status |
|---|---|---|---|
| Campos fiscais em `produtos` | ALTER TABLE | Claude | Completa |
| Preservação enriquecimento | ALTER TABLE | Claude | Completa |
| `divergencias_espelho` | View | Claude | Completa |
| `sync_pode_sobrescrever()` | Função | Claude | Completa |

**Achados:**
- **Dependência crítica:** `mestre_id UUID REFERENCES public.produto_mestre(id)` — existe em `20261102000001`.
- Campos ERP sempre sobrescrevíveis: preço, estoque, situação, NCM, CEST, peso, dimensões.
- Campos enriquecidos preservados quando `enriquecido_em > sincronizado_em`.
- View `divergencias_espelho` detecta: produto_inativo, duplicado, sync_vencido, sem_publicacao.
- **SECURITY DEFINER** em `sync_pode_sobrescrever` — aceitável pois apenas compara timestamps.
- `REVOKE EXECUTE FROM anon, authenticated` + `GRANT TO service_role`.

### Fase 3 — Taxonomia universal (`20261205100008`)
| Entidade | Tabela | Autor | Status |
|---|---|---|---|
| Seeds `taxonomia_nos` | 10 categorias raiz | Claude | Completa |
| `categoria_atributos` | Meta-schema | Claude | Completa |

**Achados:**
- Seeds idempotentes: `ON CONFLICT (perfil_ramo, slug) DO UPDATE` somente se `campos_obrigatorios IS NULL`.
- Seeds de atributos para Filtros e Motor: `ON CONFLICT DO NOTHING`.
- **Exceção de segurança:** `categoria_atributos` tem policies para `anon` e `authenticated` SELECT — correto pois são dados públicos de referência (meta-schema de categoria, não dados de produto).

### Fase 5 — Hologramas e anotações (`20261205100010`)
| Entidade | Tabela | Autor | Status |
|---|---|---|---|
| Extensões `pranchas_epc` | ALTER TABLE | Claude | Completa |
| Extensões `nos_pnc` | ALTER TABLE | Claude | Completa |
| `hologramas_epc` | Tabela nova | Claude | Completa |
| `prancha_anotacoes` | Tabela nova | Claude | Completa |

**Achados:**
- `hologramas_epc`: 4 tipos (navegação, montagem, diagnóstico, comparação).
- `prancha_anotacoes`: 5 tipos (nota, alerta, especificação, torque, sequência).
- **Segurança mista (por design):** Hologramas e anotações têm policies para `anon` (apenas ativos/públicos) e `authenticated` (todos) — correto pois são dados de exibição pública.
- Trigger `toca_atualizado_em()` em hologramas.

### Fase 6 — Porteiro, MCP e Fila (`20261205100011`)
| Entidade | Tabela | Autor | Status |
|---|---|---|---|
| `porteiro_regras` | Regras de gate | Claude | Completa |
| `porteiro_resultados` | Log de validação | Claude | Completa, **CORRIGIDO** |
| `mcp_escopos` | Autorização MCP | Claude | Completa |
| `nano_fila` | Fila enriquecimento | Claude | Completa, **CORRIGIDO** |

**Achados:**
- 6 regras seed (SKU, nome, NCM, GTIN, imagem, slug).
- 10 escopos MCP seed cobrindo Bling leitura/proposta e Conecta catálogo/enriquecimento/publicação/imagem/aplicação/código.
- **FIX aplicado:** `private.pode_ver_loja` (era `public.pode_ver_loja` — commit `e732350`).
- `porteiro_regras` e `mcp_escopos`: leitura por `authenticated` sem filtro de loja — correto (são dados globais de referência).
- `porteiro_resultados` e `nano_fila`: RLS com `private.pode_ver_loja(loja_id)` — correto (isolamento por loja).
- `nano_fila.expressao_sql` em `porteiro_regras` — expressões SQL armazenadas **não são executadas diretamente** pelas migrations, são referência para o gateway avaliar.

---

## 2. RESUMO DE SEGURANÇA (RLS/ACL)

| Tabela | RLS | Acesso anon | Acesso authenticated | Acesso service_role | Padrão |
|---|---|---|---|---|---|
| `auditoria_identidade` | ✅ | ❌ | SELECT (pode_ver_loja) | SELECT, INSERT | Forte |
| `evidencias` | ✅ | ❌ | ❌ | SELECT (fase 5) | Forte |
| `produto_industrial` | ✅ | ❌ | ❌ | ❌ (via funções) | Forte |
| `produto_loja_industrial` | ✅ | ❌ | ❌ | ❌ (via funções) | Forte |
| `publicacoes` | ✅ | ❌ | ❌ | ❌ | Forte |
| `pranchas_epc` | ✅ | ❌ | ❌ | SELECT (fase 5) | Forte |
| `nos_pnc` | ✅ | ❌ | ❌ | SELECT (fase 5) | Forte |
| `perfis_visuais` | ✅ | ❌ | ❌ | SELECT | Forte |
| `hologramas_epc` | ✅ | SELECT (ativos) | SELECT | ❌ | Público (display) |
| `prancha_anotacoes` | ✅ | SELECT (públicas) | SELECT | ❌ | Público (display) |
| `categoria_atributos` | ✅ | SELECT | SELECT | ❌ | Público (referência) |
| `porteiro_regras` | ✅ | ❌ | SELECT | ❌ | Referência |
| `porteiro_resultados` | ✅ | ❌ | SELECT (pode_ver_loja) | ❌ | Isolado |
| `mcp_escopos` | ✅ | ❌ | SELECT | ❌ | Referência |
| `nano_fila` | ✅ | ❌ | SELECT (pode_ver_loja) | ❌ | Isolado |

**Todas as 7 funções diagnósticas** (`meta_diagnostico_espelho`, `meta_matriz_aplicacoes`, `meta_matriz_intercambio`, `meta_matriz_epc`, `meta_contexto_reserva`, `meta_perfis_ficha`, `sync_pode_sobrescrever`): **REVOKE ALL + GRANT service_role**.

**`conciliar_identidade_espelho`**: **REVOKE ALL de todos inclusive service_role** — bloqueada até fluxo autorizado.

---

## 3. DEPENDÊNCIAS CRUZADAS

Todas verificadas ✅:
- `private.pode_ver_loja(uuid)` → `20261013000001`
- `private.toca_atualizado_em()` → `20261014000005`
- `fabricantes_peca` → `20261015000001`
- `fontes` → `20261015000001`
- `taxonomia_nos` → `20261014000002`
- `produtos` (FK composta) → `20261013000003`
- `produto_imagens` → `20261018000008`
- `pecas_ref`, `pecas_aplicacoes_tecnicas`, `ref_cruzada`, `versoes`, etc. → `20261015000001`
- `versao_motor` → `20261015000001`
- `produto_automacao` → `20261019000018`
- `produto_pecas_ref` → `20261015000001`
- `peca_especificacoes` → `20261015000001`
- `produto_mestre` → `20261102000001`
- `mcp_reservar_tarefa_individual` → `20261202014500`
- `produto_aplicacoes` → `20261014000002`
- `usuarios_loja` → `20261013000001`

---

## 4. PROBLEMAS IDENTIFICADOS

### P0 — Críticos
1. **META-TESTE-1-HIST limitation**: O teste `meta_fase2_espelho.sql` usa SKU diferente para o produto histórico. O unique index `produtos_loja_sku` impede dois produtos com mesmo SKU na mesma loja. O cenário original (mesmo SKU, bling_id diferente, situação 'E') **não pode ser testado sem mudança no modelo**. Registrado como limitação conhecida.

### P1 — Importantes
2. **`porteiro_regras.expressao_sql`**: Contém SQL como `'sku is not null and length(btrim(sku)) > 0'`. O mecanismo de execução (gateway que avalia essas expressões contra o registro) **não está implementado**. As regras são referência, mas sem executor são inertes.
3. **`nano_fila` sem INSERT policy**: Nenhum role tem INSERT/UPDATE/DELETE na `nano_fila`. O agente integrado ou NanoShell precisaria de um endpoint server-side (Edge Function com service_role) para reivindicar e processar tarefas.
4. **`publicacoes` sem INSERT policy**: Idem — criação de publicações requer endpoint server-side.
5. **`porteiro_resultados` sem INSERT policy**: Validações do porteiro precisam ser gravadas via service_role.

### P2 — Observações
6. ~~**`sync_pode_sobrescrever` é SECURITY DEFINER** sem `set search_path = ''`.~~ **CORRIGIDO em `bd46e77`** — adicionado `set search_path = ''` na migration 20261205100007.
7. **R03/R05 HTML references** não encontrados no repositório. São referenciados em comentários (`perfis_visuais.tokens_cor`) mas os arquivos não existem.
8. **Fase 4 (fase9) ausente**: Não há arquivo `20261205100009`. O sequenciamento pula de 100008 para 100010. Pode ser intencional (fase reservada) ou omissão.

---

## 5. TESTES EXISTENTES

### `meta_fase1_seguranca.sql` — ✅ Completo
- Verifica RLS em 7 tabelas: evidencias, produto_industrial, produto_loja_industrial, publicacoes, pranchas_epc, nos_pnc, perfis_visuais.
- Verifica ZERO privilégios para anon/authenticated (SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER).
- Verifica ZERO policies diretas (tabelas sem nenhuma policy = acesso zero).
- Testa constraints de publicações: defaults seguros, modelo 1:N, rejeição de duplicatas, slug inválido, modo inválido, status de evidência inválido.
- Testa FKs compostas em publicacoes e produto_loja_industrial.

### `meta_fase2_espelho.sql` — ✅ Completo (com limitação registrada)
- Isolamento de tenant: diagnóstico por UUID, pausa, ausência de identidade técnica.
- Isolamento inter-lojas: UUID de outra loja não identificado.
- Produto excluído bloqueado.
- Preservação de identidade, saldo, preço e pausa.
- Conciliação bloqueada para todos os roles.
- Histórico com SKU distinto (limitação: não testa mesmo SKU).

---

## 6. COBERTURA DE TESTES FALTANTE

| Área | O que falta |
|---|---|
| `meta_matriz_aplicacoes` | Teste com dados de genealogia (versões, motores, aplicações) |
| `meta_matriz_intercambio` | Teste com referências cruzadas e evidências |
| `meta_matriz_epc` | Teste com pranchas e nós PNC |
| `meta_contexto_reserva` | Teste com reserva + diagnóstico integrado |
| `meta_perfis_ficha` | Teste com perfis visuais e cores |
| `hologramas_epc` | Teste de RLS (anon vê apenas ativos) |
| `prancha_anotacoes` | Teste de RLS (anon vê apenas públicas) |
| `categoria_atributos` | Teste de seeds e constraints |
| `porteiro_regras` seeds | Teste de idempotência |
| `mcp_escopos` seeds | Teste de constraints |
| `nano_fila` | Teste de unique constraint e estados |
| `sync_pode_sobrescrever` | Teste de lógica de preservação |
| `divergencias_espelho` | Teste de view com cenários |

---

## 7. SUMÁRIO

- **11 migrações**, **15 tabelas novas/estendidas**, **8 funções**, **1 view**, **1 enum**, **1 trigger function**.
- **Segurança:** Padrão consistente de `REVOKE ALL` + grants seletivos. Isolamento por loja via `pode_ver_loja`. Nenhuma tabela de produto/evidência/auditoria exposta diretamente.
- **Todas as funções diagnósticas** retornam `escrita_liberada=false` — somente leitura confirmada.
- **Dependências:** Todas resolvidas em migrações anteriores.
- **CI:** 16/16 checks passando em `66d6fa8`.
- **Cobertura de testes:** 2 suites (segurança + espelho). Funções diagnósticas complexas sem testes dedicados.
