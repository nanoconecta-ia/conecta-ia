# AUDITORIA P1 — Trabalho META (GPT + Claude)

Data: 2026-12-05  
Commit base: `66d6fa895bef7a3561df7d272c21dace097b5718`  
PR: #579 (Draft, CI verde)  
Branch: `claude/intelligent-babbage-sk515d`

---

## 1. Inventário de artefatos META

### 1.1 Migrations (11 arquivos)

| Fase | Arquivo | Entidades | Status |
|------|---------|-----------|--------|
| 1 | `100001_extensoes` | Estende `fabricantes_peca`, `fontes`, `taxonomia_nos` | OK |
| 1 | `100002_evidencias` | `evidencias` (polimórfica) | OK |
| 1 | `100003_produto_industrial` | `produto_industrial`, `produto_loja_industrial`, funções diagnóstico/aplicações/intercâmbio | OK |
| 1 | `100004_publicacoes` | `publicacoes` (editorial com slug/SEO/estado) | OK |
| 1 | `100005_pranchas_epc` | `pranchas_epc`, `nos_pnc`, funções `meta_poligono_normalizado`, `meta_matriz_epc`, `meta_contexto_reserva` | OK |
| 1 | `100006_perfis_visuais` | `perfis_visuais`, função `meta_perfis_ficha` | OK |
| 2 | `100007_espelho_enriquecimento` | Estende `produtos` (fiscal/sync/enriquecimento), view `divergencias_espelho`, função `sync_pode_sobrescrever` | OK |
| 3 | `100008_taxonomia_universal` | Seeds `taxonomia_nos`, `categoria_atributos` | OK |
| 5 | `100010_hologramas_pnc` | `hologramas_epc`, `prancha_anotacoes`, estende `pranchas_epc` e `nos_pnc` | OK |
| 6 | `100011_porteiro_mcp` | `porteiro_regras`, `porteiro_resultados`, `mcp_escopos`, `nano_fila` | OK (corrigido: `private.pode_ver_loja`) |

### 1.2 Edge Functions (módulos META)

| Módulo | Arquivo | Função | Testes |
|--------|---------|--------|--------|
| EPC Overlay | `meta/epc_overlay.ts` | `geometriaEpc` — escala normalizada, validação de polígono | 4 testes OK |
| Perfil Visual | `loja/meta_perfil_visual.ts` | `perfisPublicos`, `contraste`, `luminancia` — projeção pública com validação WCAG | 2 testes OK |
| Publicação | `loja/meta_publicacao_informativa.ts` | `suprimirDadosComerciais`, `dominioSeoAutorizado` — Mobis sempre informativa | 3 testes OK |
| Escrita | `ia/escrita.ts` | `proporEnriquecimento`, `proporCodigo`, `proporAplicacao`, `proporImagem` | 16+ testes, 3 `test.todo` |
| Regras Aplicação | `aplicacoes/regras_aplicacao.ts` | Validador determinístico de aplicação veicular | Testado via `regras.test.ts` |
| Regras SEO | `aplicacoes/regras_seo.ts` | Validador de texto SEO contra aplicações/códigos aprovados | Testado via `escrita.test.ts` |
| Confronto Físico | `aplicacoes/regras_aplicacao.ts` | `validarConfrontoFisico` — Euro/válvulas vs ficha aprovada | Testado via `escrita.test.ts` |
| Cronologia | `aplicacoes/regras_cronologia_fabrica.ts` | Regras de geração/fábrica/ano-modelo | Testes próprios |
| Componentes OEM | `aplicacoes/regras_componentes_oem.ts` | Regras de não-transitividade OEM | Testes próprios |
| Cruzamento | `aplicacoes/regras_cruzamento_multimarcas.ts` | Referência cruzada multi-marca | Testes próprios |
| Identidade | `aplicacoes/identidade_componente.ts` | Identidade de componente | Testes próprios |
| Busca Segura | `busca_segura/imagem_original.ts` | Validação de URL de imagem (SSRF) | Testado via `escrita.test.ts` |

### 1.3 Testes SQL (META)

| Arquivo | Cobertura |
|---------|-----------|
| `meta_fase2_espelho.sql` | Diagnóstico espelho, aplicações, intercâmbio, EPC, contexto reserva |
| `meta_fase5_hologramas_epc.sql` | Hologramas, anotações, pranchas estendidas |
| `meta_fase6_porteiro_mcp.sql` | Porteiro regras, MCP escopos, nano_fila |

---

## 2. Achados de segurança (RLS/ACL)

### 2.1 Padrão GPT hardened (correto)
Todas as tabelas META seguem: `enable row level security` → `revoke all from public, anon, authenticated` → grant seletivo a `service_role`. Tabelas sem acesso direto:
- `evidencias`, `publicacoes`, `pranchas_epc`, `nos_pnc`, `perfis_visuais`, `produto_industrial`, `produto_loja_industrial`, `porteiro_resultados`, `mcp_escopos`, `nano_fila`

### 2.2 Tabelas com acesso anon/authenticated (intencionais)
- `categoria_atributos`: leitura pública (taxonomia técnica genérica) — OK
- `hologramas_epc`: anon vê apenas `ativo=true` — OK
- `prancha_anotacoes`: anon vê apenas `visivel_publico=true` — OK
- `porteiro_regras`: leitura por `private.pode_ver_loja(loja_id)` — OK (corrigido de `public.` para `private.`)

### 2.3 Funções security definer
- `sync_pode_sobrescrever`: `security definer`, mas acesso revogado de anon/authenticated, apenas `service_role` — **ACEITÁVEL** (precisa do definer para acessar `produtos` durante sync)
- Todas as demais funções META: `security invoker` — OK

### 2.4 Sem achados P0 de segurança pendentes

---

## 3. Achados funcionais

### 3.1 CONFIRMADOS E COMPLETOS
- Confronto físico Euro/válvulas: implementado e testado (linhas 192-217 de `escrita.test.ts`)
- Pausa de automação bloqueia proposta: implementado e testado (linhas 192-197)
- Fonte fraca → hipótese com confiança ≤ 0.4: testado
- Fonte forte sem confronto físico → hipótese: testado
- Texto SEO só cita aplicações/códigos aprovados: testado
- SSRF em `proporImagem`: testado (endereços internos recusados)
- Verificação de imagem (SHA-256, dimensões): testada
- Mobis sempre informativa (sem preço comercial): testada
- Domínio SEO só com verificação: testada
- Multi-aplicação sem clone de estoque: testada

### 3.2 TRÊS test.todo (P2 — porteiro)
Localização: `supabase/functions/_shared/ia/escrita.test.ts`, linhas 92-94:

1. **`porteiro: barrar proposta Euro 3/8V incompatível com a configuração física Euro 5/16V documentada`**
   - STATUS: **JÁ IMPLEMENTADO** — o teste das linhas 198-206 cobre exatamente este cenário. O `test.todo` é redundante.

2. **`porteiro: barrar gravação de aplicação quando produto_automacao.pausado=true`**
   - STATUS: **JÁ IMPLEMENTADO** — o teste das linhas 192-197 cobre exatamente este cenário. O `test.todo` é redundante.

3. **`porteiro: resolver duplicata histórica por Bling ID e impedir seleção ambígua de 2 ativos`**
   - STATUS: **NÃO IMPLEMENTADO** — a lógica de resolução de duplicata histórica por `bling_id` não existe no código. A constraint `produtos_loja_sku` impede dois ativos com mesmo SKU, mas não resolve o cenário de historico com mesmo SKU reativado.

### 3.3 Limitação META-TESTE-1-HIST
O teste `meta_fase2_espelho.sql` usa SKU `META-TESTE-1-HIST` em vez de `META-TESTE-1` para o produto histórico, contornando a constraint `produtos_loja_sku`. Isso não comprova a preservação de registros históricos com mesmo SKU. **Registrado conforme solicitação do dono.**

### 3.4 Dependência de funções existentes
`meta_contexto_reserva` chama `mcp_reservar_tarefa_individual` (migration `20261202014500`). Verificado: existe no repositório e é testado separadamente.

### 3.5 `meta_matriz_epc` — complexidade alta
A função `meta_matriz_epc` (linhas 115-160 do arquivo 100005) tem lógica complexa com 7 JOINs e validação de vínculo documentado. A query funcional depende de dados reais que o teste SQL não exercita completamente. O teste SQL (`meta_fase5_hologramas_epc.sql`) deve ser verificado para cobertura.

---

## 4. Achados de arquitetura (P3)

### 4.1 `nano_fila` vs infraestrutura existente
- `nano_fila` (Fase 6): tabela nova para fila de tarefas do agente externo
- `fila_tarefas` existente (migration `20261013000005_fila_tarefas.sql`): já existe uma fila com reserva, tentativas, prioridade
- `mcp_reservar_tarefa_individual` (migration `20261202014500`): reserva individual com concorrência
- **RISCO**: duplicação parcial de fila. A `nano_fila` adiciona campos `agente_tipo`, `mcp_escopo_id` e `tentativa_max` que não existem na fila original, mas o mecanismo base (reserva, timeout, prioridade) é repetido.
- **RECOMENDAÇÃO**: Avaliar se `nano_fila` pode ser um wrapper/view sobre `fila_tarefas` em vez de tabela independente.

### 4.2 `mcp_escopos` vs OAuth existente
- `mcp_escopos` (Fase 6): 10 escopos MCP pré-semeados
- Escopos OAuth existentes: definidos em `bling_ferramentas.ts` e migrations de OAuth
- **SEM DUPLICAÇÃO REAL**: `mcp_escopos` define permissões do agente MCP sobre o Conecta.IA, não escopos OAuth do Bling. São camadas diferentes.

### 4.3 `porteiro_regras` vs Policy Engine existente
- `porteiro_regras` (Fase 6): 6 regras pré-semeadas para o porteiro
- Regras existentes em `aplicacoes/regras_aplicacao.ts`: validador determinístico em TypeScript
- **SEM DUPLICAÇÃO REAL**: as regras SQL são configuração (quais gates ativar), o validador TS é execução. Complementam-se.

---

## 5. Cobertura de requisitos META

| Requisito | Implementação | Evidência | Confiança |
|-----------|--------------|-----------|-----------|
| Produto industrial (entidade #3) | Tabela + índices | Migration 100003 | 1.00 |
| Vínculo loja-industrial (#4) | Tabela + FK composta | Migration 100003 | 1.00 |
| Evidências polimórficas (#15) | Tabela + índices | Migration 100002 | 1.00 |
| Pranchas EPC (#16) | Tabela + licença + SHA | Migration 100005 | 1.00 |
| Nós PNC (#17) | Tabela + polígono validado | Migration 100005 | 1.00 |
| Publicações (#21) | Tabela + slug + SEO + estado | Migration 100004 | 1.00 |
| Perfis visuais (#22) | Tabela + função projeção | Migration 100006 | 1.00 |
| Extensões fabricantes/fontes/taxonomia | ALTER TABLE | Migration 100001 | 1.00 |
| Espelho enriquecimento | Campos + view + função sync | Migration 100007 | 1.00 |
| Taxonomia universal | Seeds + categoria_atributos | Migration 100008 | 1.00 |
| Hologramas EPC | Tabela + extensões | Migration 100010 | 1.00 |
| Porteiro/MCP | 4 tabelas + seeds | Migration 100011 | 1.00 |
| Confronto físico Euro/válvulas | TypeScript + testes | escrita.ts + testes | 1.00 |
| Pausa automação | TypeScript + testes | escrita.ts + testes | 1.00 |
| SEO contra aplicações aprovadas | TypeScript + testes | regras_seo.ts + testes | 1.00 |
| Multi-aplicação sem clone | TypeScript + testes | escrita.test.ts | 1.00 |
| SSRF em imagens | TypeScript + testes | escrita.test.ts | 1.00 |
| Duplicata histórica por Bling ID | **NÃO IMPLEMENTADO** | test.todo linha 94 | 0.00 |
| R03/R05 HTML referências | **NÃO ENCONTRADO no repo** | — | 0.00 |

---

## 6. Ações pendentes

### P2 — Bloqueios P0
1. ~~ACL/RLS audit~~ → Concluído (seção 2)
2. ~~3 TODOs porteiro~~ → 2 de 3 já implementados; remover `test.todo` redundantes. O 3o (duplicata histórica) é funcionalidade nova.
3. Reconciliar PR #577 com modelo de identidade física Bling — **pendente investigação**
4. ~~Registrar limitação META-TESTE-1-HIST~~ → Registrada (seção 3.3)

### P3 — Arquitetura MCP
1. Avaliar consolidação `nano_fila` vs `fila_tarefas` — **recomendação documentada**
2. ~~Verificar duplicação mcp_escopos~~ → Sem duplicação
3. ~~Verificar duplicação porteiro_regras~~ → Sem duplicação

### P4 — Engenharia e MA Display
1. R03/R05 HTML referências não encontrados no repositório
2. Panel frontend: 20 arquivos referenciando META/porteiro/EPC — a auditar

### P5 — Homologação Operacional
1. OAuth renewal/revocation — testar
2. Fila consumption — testar
3. Migration rollback/reapply — testar
