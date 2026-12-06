# Auditoria ACL/RLS — Migrações META (Fases 0–6)

**Data:** 2026-12-06  
**Branch:** `claude/intelligent-babbage-sk515d`  
**Auditor:** Claude Code

---

## 1. RLS

Todas as 15 tabelas META possuem `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.

## 2. Grants de Função

Todas as funções `SECURITY DEFINER` possuem `set search_path = ''`.  
Todas as RPCs são concedidas apenas a `service_role` — nenhuma é acessível via REST por `anon` ou `authenticated`.

| Função | Schema | Grant | Corrigido |
|---|---|---|---|
| `meta_diagnostico_espelho` | public | service_role | — |
| `meta_matriz_aplicacoes` | public | service_role | — |
| `meta_matriz_intercambio` | public | service_role | — |
| `meta_poligono_normalizado` | private | service_role | — |
| `meta_matriz_epc` | public | service_role | — |
| `meta_contexto_reserva` | public | service_role | — |
| `meta_perfis_ficha` | public | service_role | — |
| `sync_pode_sobrescrever` | public | service_role | `set search_path = ''` adicionado em `bd46e77` |
| `conciliar_identidade_espelho` | public | **REVOGADA de TODOS** | — |

## 3. Policies por Tabela

### Isolamento por loja (pode_ver_loja)
| Tabela | SELECT anon | SELECT authenticated | INSERT/UPDATE/DELETE |
|---|---|---|---|
| `auditoria_identidade` | — | `pode_ver_loja(loja_id)` | Nenhum |
| `porteiro_resultados` | — | `pode_ver_loja(loja_id)` | Nenhum |
| `nano_fila` | — | `pode_ver_loja(loja_id)` | Nenhum |

### Referência global
| Tabela | SELECT anon | SELECT authenticated | INSERT/UPDATE/DELETE |
|---|---|---|---|
| `categoria_atributos` | `true` (taxonomia pública) | `true` | Nenhum |
| `hologramas_epc` | `ativo = true` | `true` | Nenhum |
| `prancha_anotacoes` | `visivel_publico = true` | `true` | Nenhum |
| `porteiro_regras` | — | `true` (regras globais) | Nenhum |
| `mcp_escopos` | — | `true` (definições) | Nenhum |

### Sem policy direta (REVOKE ALL, acesso somente via service_role)
| Tabela |
|---|
| `evidencias` |
| `produto_industrial` |
| `produto_loja_industrial` |
| `publicacoes` |
| `pranchas_epc` |
| `nos_pnc` |
| `perfis_visuais` |

## 4. Veredicto

- **Nenhuma tabela META expõe dados de produto, preço, estoque ou dados de lojista ao anon.**
- **Nenhuma tabela META permite INSERT/UPDATE/DELETE por nenhum role via policy** — todas as escritas requerem endpoint server-side com service_role.
- **Isolamento entre lojas:** Consistente via `private.pode_ver_loja()` onde há `loja_id`.
- **Tabelas de referência global:** Corretamente sem filtro por loja (taxonomia, regras, escopos, hologramas são dados de referência compartilhados).

**Status: APROVADO para homologação. Nenhum problema de segurança ACL/RLS identificado.**
