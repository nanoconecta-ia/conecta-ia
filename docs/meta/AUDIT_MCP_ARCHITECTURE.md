# Auditoria META Fase 6 — Porteiro, Escopos MCP e Fila Nano

**Data:** 2026-12-06  
**Migration:** `20261205100011_meta_fase6_porteiro_mcp.sql`  
**Branch:** `claude/intelligent-babbage-sk515d`  
**Status:** APROVADO para homologação (sem vulnerabilidades de segurança)

---

## 1. porteiro_regras — Gates de qualidade

| Aspecto | Resultado |
|---------|-----------|
| RLS | Habilitado; SELECT para authenticated |
| Isolamento | Global (regras são universais, não por loja) — correto |
| Seed | 6 regras: identidade (SKU, GTIN), fiscal (NCM), descrição, imagem, publicação |
| Categorias | 10 categorias CHECK constraint |
| Severidade | 3 níveis: bloqueia, alerta, informativo |
| Escrita | Sem política INSERT/UPDATE/DELETE — somente via service_role |

**Achados:**
- P1: `expressao_sql` armazena fragmentos SQL mas **não existe executor implementado**.
  As expressões são textual/declarativas, não executadas dinamicamente.
  Um executor futuro **deve** usar prepared statements parametrizados, nunca `EXECUTE`
  direto com interpolação, para evitar SQL injection.
- P0: Nenhuma vulnerabilidade identificada no estado atual.

---

## 2. porteiro_resultados — Log de validação

| Aspecto | Resultado |
|---------|-----------|
| RLS | Habilitado; SELECT com `pode_ver_loja(loja_id)` |
| Isolamento | Por loja — correto |
| FK | produto_id → produtos, regra_id → porteiro_regras, loja_id → lojas |
| Índices | (produto_id, validado_em DESC), (loja_id, passou) WHERE NOT passou |
| Escrita | Sem política INSERT — INSERT somente via service_role |

**Achados:**
- P1: INSERT no servidor precisa ser implementado — a tabela existe mas nenhuma
  edge function popula `porteiro_resultados` atualmente.
- Sem vulnerabilidade de segurança.

---

## 3. mcp_escopos — Autorização granular por ferramenta

| Aspecto | Resultado |
|---------|-----------|
| RLS | Habilitado; SELECT para authenticated |
| Isolamento | Global (escopos são universais) — correto |
| Seed | 10 ferramentas com tipo_acesso e nivel_risco_minimo |
| Validação | CHECK regex no nome da ferramenta (`^[a-z_]+(\.[a-z_]+)+$`) |
| campos_protegidos | Array de campos que nunca são alterados sem aprovação |
| Escrita | Sem política INSERT/UPDATE — somente via service_role |

**Achados:**
- Modelo coerente com o Policy Engine (`escrita.ts`): `tipo_acesso` mapeia para
  os níveis do MCP (leitura → direto, proposta → requer aprovação, escrita_aprovada
  → pós-aprovação humana).
- `nivel_risco_minimo` CRITICAL em `preparar_alteracao_preco` — coerente com a
  regra mestra de não alterar preço sem autorização.
- P2: `campos_protegidos` é declarativo; enforcement no gateway (`escrita.ts`)
  ainda não usa este campo para bloquear escrita em campos específicos.

---

## 4. nano_fila — Fila de enriquecimento priorizada

| Aspecto | Resultado |
|---------|-----------|
| RLS | Habilitado; SELECT com `pode_ver_loja(loja_id)` |
| Isolamento | Por loja — correto |
| FSM | 5 estados: pendente → em_andamento → concluido/falhou/cancelado |
| Unique | (loja_id, produto_id, tipo, estado) — evita duplicata na mesma tarefa |
| Deadline | Padrão 15s por SKU conforme especificação |
| Retentativas | max_tentativas=3 por padrão |
| Tipos | 7 tipos de tarefa com CHECK constraint |
| Índice | Parcial em pendentes: (loja_id, estado, prioridade DESC, criado_em) |
| Escrita | Sem política INSERT/UPDATE — somente via service_role |

**Achados:**
- P1: Nenhuma edge function consome a fila atualmente. A reivindicação (`UPDATE SET
  estado='em_andamento', reivindicado_por=..., reivindicado_em=now()`) e conclusão
  devem ser implementadas no servidor.
- O unique constraint na combinação (loja, produto, tipo, estado) permite múltiplas
  entradas do mesmo tipo se em estados diferentes (ex: uma `concluido` e uma `pendente`),
  o que é correto para re-execuções.
- P0: Sem vulnerabilidade de segurança.

---

## 5. Segurança consolidada

| Controle | Status |
|----------|--------|
| RLS em todas as 4 tabelas | OK |
| Isolamento por loja (resultados, fila) | OK via `pode_ver_loja` |
| Sem INSERT/UPDATE/DELETE políticas | OK — escrita só via service_role |
| Sem SECURITY DEFINER nesta migration | OK — nenhuma função definida |
| CHECK constraints em todos os enums | OK |
| Sem segredos expostos | OK |

---

## 6. Pendências técnicas (não são vulnerabilidades)

| ID | Prioridade | Descrição | Status |
|----|-----------|-----------|--------|
| MCP-P1-EXECUTOR | P1 | Executor de `expressao_sql` não implementado | Pendente |
| MCP-P1-FILA | P1 | Consumer da nano_fila não implementado | Pendente |
| MCP-P1-RESULTADOS | P1 | INSERT em porteiro_resultados não implementado | Pendente |
| MCP-P2-CAMPOS | P2 | `campos_protegidos` não enforced no gateway | Pendente |

**Conclusão:** A migration é segura, bem estruturada e consistente com o modelo de
segurança do projeto (RLS + service_role + Policy Engine). As pendências são
funcionais, não de segurança.
