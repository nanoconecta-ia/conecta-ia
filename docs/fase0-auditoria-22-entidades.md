# Fase 0.1 — Auditoria e Reconciliação das 22 Entidades META

**Branch:** `claude/intelligent-babbage-sk515d`
**Commit-base:** `3cd1bcc feat(identidade): RPC de conciliação de identidade ERP e auditoria`
**Data:** 2026-12-05

## Contagem explícita das 22 entidades (META § 2)

A tabela META § 2 tem 15 linhas, mas agrupa sub-entidades com "/".
Expandindo conforme a regra "fabricante/alias = 1 entidade, oem/vinculo_oem = 1 entidade",
os 4 veículos e 3 propostas contam individualmente:

| # | Entidade META | Tabela(s) existente(s) | Status |
|---|---|---|---|
| 1 | espelho_produto | `produtos` (loja_id + bling_id), `produto_mestre`, `produto_origem`, `auditoria_identidade` | REUSAR |
| 2 | fabricante / alias | `fabricantes_peca` (id, nome, pais) | ESTENDER — falta alias normalizado, ativos visuais, licença |
| 3 | produto_industrial | — nenhuma — | LACUNA — peça técnica independente do SKU comercial |
| 4 | produto_loja_industrial | `produto_pecas_ref` (produto_id + peca_id) | ESTENDER — falta produto_industrial_id explícito |
| 5 | categoria | `taxonomia_nos` (pai_id, slug, nome, perfil_ramo) | REUSAR — adicionar ícone e campos obrigatórios por categoria |
| 6 | montadora | `montadoras` (nome, pais_origem) | REUSAR |
| 7 | modelo | `modelos` (montadora_id, plataforma_id, nome, categoria) | REUSAR |
| 8 | motor | `motores`, `familias_motor`, `versao_motor` | REUSAR |
| 9 | versao | `versoes`, `geracoes`, `plataformas` | REUSAR |
| 10 | aplicacao | `pecas_aplicacoes_tecnicas` (peca_id, versao_id, motor_id, mercado, período, restrições) | REUSAR |
| 11 | oem / vinculo_oem | `pecas_ref` (classe, código, montadora_id), `produto_codigos` (tipo oem/fabricante) | ESTENDER — falta namespace montadora + normalização + sucessão direcional |
| 12 | intercambio | `ref_cruzada` (origem/destino, tipo, mercado, evidência) | REUSAR — tipos já cobrem equivalência, sucessão, substituto |
| 13 | especificacao | `peca_especificacoes` (peca_id, nome, valor_num, unidade, tolerância) | REUSAR |
| 14 | fonte | `fontes` (tipo, titulo, url, documento, versao, mercado, licenciada) | ESTENDER — falta hash, trecho, confiança estimada, campo suportado |
| 15 | evidencia | embutida em fonte_id + verificado_em em cada tabela | ESTENDER — falta entidade dedicada para múltiplas evidências por relação |
| 16 | prancha | — nenhuma — | LACUNA |
| 17 | no_pnc | — nenhuma — | LACUNA |
| 18 | proposta | `agente_propostas` (loja_id, tarefa_id, agente, estado, hash, versão) | REUSAR |
| 19 | tentativa | `agente_operacoes` (proposta_id, loja_id) | REUSAR |
| 20 | decisao | `agente_aprovacoes` (proposta_id, user_id, decisão, escopo, hash) | REUSAR |
| 21 | publicacao | `produtos.publicado` (boolean) + RPC `publicar_produto` | ESTENDER — boolean insuficiente; falta slug, versão, revisão, política SEO |
| 22 | perfil_visual | — nenhuma — | LACUNA |

## Resumo de classificação

| Classificação | Quantidade | Entidades |
|---|---|---|
| REUSAR | 11 | espelho_produto, categoria, montadora, modelo, motor, versao, aplicacao, intercambio, especificacao, proposta, tentativa, decisao |
| ESTENDER | 7 | fabricante/alias, produto_loja_industrial, oem/vinculo_oem, fonte, evidencia, publicacao, categoria (ícone) |
| LACUNA | 4 | produto_industrial, prancha, no_pnc, perfil_visual |

**Nota:** A entidade `publicacao` estava duplicada na auditoria anterior como ESTENDER + LACUNA.
Resolução: `publicacao` é **ESTENDER** — a tabela `produtos` tem o campo `publicado` e a RPC
`publicar_produto`, mas precisa ser promovida a entidade dedicada com slug, versão técnica,
estado de publicação separado do produto, e controle de SEO/disponibilidade.

## Inventário de objetos do banco

| Objeto | Quantidade |
|---|---|
| Tabelas | ~140 (public + private) |
| Migrações SQL | 98 |
| Políticas RLS | 119 |
| Funções/views/triggers/indexes | ~560 total |

## PRs abertas relevantes

| PR | Título | Branch | Impacto na implementação |
|---|---|---|---|
| #579 | Conciliação de identidade ERP e auditoria | `claude/intelligent-babbage-sk515d` (esta) | Base — RPC `conciliar_identidade_espelho`, `auditoria_identidade` |
| #578 | Nano: piloto MCP First com OAuth e fila existente | `feat/nano-mcp-first-20261205` | Reusar gateway MCP e fila |
| #577 | fix(sync): preservar históricos e bloquear conflitos de SKU ativo | `fix/bling-sync-identidade-576` | Preserva identidade espelho |
| #555 | Porteiro: concessão explícita do lojista a agentes MCP | `feat/porteiro-concessao-lojista-20261202` | Base de autorização |
| #554 | MA Display: filtros globais por montadora, marca e cascata real | `feat/ma-filtros-globais-20261202` | Reusar cascata |

## Plano de migrações (Fase 1)

### Extensões a tabelas existentes
1. `fabricantes_peca` — ADD alias_normalizado, ativos_visuais jsonb, licenca_uso text
2. `fontes` — ADD hash_conteudo, trecho_permitido, confianca_estimada, campo_suportado
3. `taxonomia_nos` — ADD icone text, campos_obrigatorios jsonb (se não existir)

### Novas tabelas
4. `evidencias` — id, fonte_id, campo, relacionamento_id, tipo_relacionamento, trecho, hash, verificado_em, confianca, status
5. `produto_industrial` — fabricante_id + mpn_normalizado + mpn_original + gtin + categoria_id + especificacoes_versao
6. `produto_loja_industrial` — loja_id + produto_id + produto_industrial_id + aprovado + historico
7. `publicacoes` — produto_id, loja_id, slug, versao_tecnica, estado, revisao, imagem_autorizada, politica_disponibilidade, seo jsonb
8. `pranchas_epc` — id, versao, mercado, grupo, imagem_url, largura, altura, revisao, fonte_id
9. `nos_pnc` — id, prancha_id, oem_associado, poligono jsonb (coordenadas normalizadas), evidencia_id
10. `perfis_visuais` — id, escopo (marca/montadora), tokens_cor jsonb, contraste_validado, logotipo_url, versao, aprovado

Cada migração tem rollback (DOWN) correspondente.
