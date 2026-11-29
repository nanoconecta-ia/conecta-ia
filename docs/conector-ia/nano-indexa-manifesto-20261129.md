# Nano Indexa — manifesto e inventário P0

**Data:** 29/11/2026 · **Status:** candidato (Issue #521) · **SHA de origem:** `cdcb272f` · **Branch isolada:** `ccr-27b0eba3-nano-indexa-20261129`

**Natureza:** manifesto declarativo + inventário em leitura pura. **Não autoriza** merge para `main`, deploy, escrita operacional, worker, publicação, substituição de ativos visuais, criação de tabela ou alteração em Bling, Supabase operacional, preços, estoque, cadastro, permissões ou produção.

**Autoriza:** criação da Skill coordenadora `.claude/skills/nano-indexa/SKILL.md` e a presente documentação, em branch isolada, PR draft, para revisão independente do proprietário.

---

## 1. Propósito

Preencher a única lacuna estrutural de coordenação do ecossistema: **nenhuma das 11 Skills existentes é coordenadora**. Todas são verticais. Nano Indexa coordena a indexação e o enriquecimento contínuo do catálogo acionando essas verticais, as ferramentas do `registro.ts`, a fila existente e as integrações já implementadas — sem construir motor novo.

Na analogia do Milho (`docs/conector-ia/principio-milho-sku-oem-20261128.md`): Nano Indexa é o **fertilizante**. O SKU mestre do Bling é a semente. As aplicações individualizadas são os grãos. Multiplica-se conhecimento; nunca estoque.

## 2. Precedência e reutilização obrigatória

A Issue #521 condiciona: "não duplicar serviços, registros ou autoridades". Nano Indexa reutiliza integralmente os artefatos abaixo. **Não substitui, não renomeia, não espelha.**

| Área | Artefato existente reutilizado | Papel |
|---|---|---|
| Fila | `supabase/functions/enriquecimento-fila/index.ts` (v1 ACTIVE) | Enfileirador existente — Nano Indexa alimenta, não substitui |
| Planejamento | `supabase/functions/_shared/agente/fila.ts` → `planejarFila()` | Função pura de classificação — aproveitada como está |
| Propostas | Tabela `agente_propostas` + RPCs `agente_proposta_decidir`, `agente_proposta_iniciar_execucao` | Persistência versão+hash existente |
| Auditoria | Trigger `private.auditoria_imutavel` | Imutabilidade existente no Supabase |
| Policy | `_shared/conector/policy.ts` | Guardião existente; decisão vinculante |
| Contexto | `_shared/contexto/contexto.ts` (Contexto Vivo) | Identidade do servidor, não do cliente |
| Gateway | `_shared/conector/gateway.ts` | Servidor MCP existente; cliente ainda não existe |
| Pausa | Tabela `produto_automacao` | Controle de pausa existente; respeitado |
| Rastreabilidade | Tabela `fontes` (89 arquivos referenciam) + CHECKs em 6 tabelas | Infraestrutura existente — Nano Indexa só preenche |
| Ferramentas | `_shared/conector/registro.ts` (~60 ferramentas) | Acionadas via gateway; nenhuma nova nesta versão |

## 3. Cobertura das 12 capacidades

Veja a tabela completa no SKILL.md. Resumo quantitativo:

- **3 capacidades implementadas:** aplicações, imagens, rastreabilidade
- **6 capacidades parciais:** indexação de códigos, taxonomia, SEO interno, lacunas/duplicidades, revisão técnica, mapa mental
- **3 lacunas totais:** pesquisa EPC, composição com dados, oportunidades comerciais

As 3 lacunas totais **ficam fora do escopo desta Skill**. Cada uma exige trabalho próprio com autorização específica. Registradas no SKILL.md para transparência; não serão preenchidas por iniciativa de Nano Indexa.

## 4. Sobreposição com Skills existentes

Três Skills têm sobreposição direta com capacidades Nano Indexa:

- `nano-fabricantes-marcas-skus` — sobrepõe capacidade 1 (indexação de códigos)
- `nano-identidade-automotiva` — sobrepõe capacidades 2 e 8 (aplicações, lacunas)
- `nano-vitrine-fabricantes-e-marcas` — sobrepõe capacidades 1 e 4 (códigos, composição)

Resolução: Nano Indexa **aciona** essas três quando a capacidade correspondente precisa rodar. Cada uma mantém seu escopo. Nano Indexa não duplica seu conteúdo.

## 5. Coordenação com Issues #198 e #201

Ambas abertas, sem PR merged, com escopo adjacente.

- **#198** — "Catálogo automotivo descobrível por Google, Merchant, ChatGPT e agentes" → camada **externa** de publicação e SEO
- **#201** — "Aba Fabricantes e Marcas por loja: vitrine SSR, NF→marca→SKU, cruzamentos homologados" → vertical de **marca**
- **#521** — "Nano Indexa — Skill coordenadora de indexação e enriquecimento" → coordenadora **interna** de dados técnicos

**Risco:** se cada issue criar "sua Skill coordenadora", aparecem três coordenadores concorrentes — violação direta de "não duplicar autoridades".

**Posição proposta nesta Skill, sujeita à aprovação do proprietário:** Nano Indexa é a coordenadora única; #198 e #201 são verticais acionadas, não concorrentes. Até o proprietário decidir, a Skill não executa fluxos que cruzem o escopo das duas — fica em modo diagnóstico.

## 6. Piloto CI003696 — somente leitura

Conforme sua ordem explícita de 29/11 ("pode deixar por ora os itens"), as três inconsistências diagnosticadas em auditoria anterior permanecem:

1. `codigo_oem` das duas páginas de aplicação = `22100-4A701` (cabeçote), quando o motor parcial é `3J023-4AU00`
2. Páginas publicadas e indexáveis com `confianca=0.55`, `ano_final=null`, texto da restrição diz "Aplicação candidata"
3. Seis códigos `-4A0xx` aprovados sob justificativa Euro 5 cujo próprio texto de fonte diz pertencer à variante anterior

Nano Indexa, quando acionada sobre CI003696, **relata e propõe — não grava**. Qualquer correção segue o fluxo do Porteiro: proposta em `agente_propostas`, revisão humana, decisão do proprietário.

## 7. Governança herdada

- `produto_automacao.pausado` bloqueia qualquer proposta.
- Policy Engine decide por ferramenta; decisão vinculante.
- Auditoria imutável registra toda proposta e decisão.
- Isolamento multi-loja: `loja_id` sempre do servidor.
- Propositor ≠ aprovador.
- Imagens ilustrativas são marcadas como referência, não como prova; nunca sobrescrevem originais.
- Imagem real × ilustrativa × ausente são estados distintos.
- EOM não tem definição canônica no repositório; Nano Indexa trata como pendência de definição do proprietário.

## 8. Decisões pendentes do proprietário

Esta Skill foi escrita assumindo as posições abaixo. Confirmação (ou retificação) necessária antes de qualquer execução real.

| # | Decisão | Posição assumida nesta versão |
|---|---|---|
| 1 | Coordenação com #198/#201 | Nano Indexa coordena; #198/#201 são verticais acionadas |
| 2 | Definição canônica de EOM | Pendente; tratada como "referência de montadora a confirmar" |
| 3 | 3 lacunas totais (EPC/Radar/Composição) | Fora do escopo desta versão; registradas no SKILL.md |
| 4 | Religar `MapaMental.tsx` | Propor em manifesto separado; não religar nesta Skill |
| 5 | Branch isolada | Criada: `ccr-27b0eba3-nano-indexa-20261129`, independente de `ccr-27b0eba3-9jdznx` (PR #520) |

## 9. O que esta entrega contém

Dois arquivos, nada mais:

- `.claude/skills/nano-indexa/SKILL.md` — Skill coordenadora declarativa
- `docs/conector-ia/nano-indexa-manifesto-20261129.md` — este documento

Nenhuma alteração em código executável. Nenhuma edge function nova. Nenhuma migração. Nenhuma mudança em `maIcones.ts`, `registro.ts`, `policy.ts`, `gateway.ts`, `enriquecimento-fila` ou qualquer artefato operacional.

## 10. Plano de rollback

Reverter esta entrega significa deletar os dois arquivos. Como nada mais foi tocado, o repositório volta ao SHA `cdcb272f` sem efeito colateral. O rollback é a ação `git revert` do commit único desta branch.

## 11. Testes de aceite (declarativos, não executados nesta entrega)

Quando a Skill for homologada e eventualmente ligada a um fluxo real, os testes mínimos de aceite devem incluir:

1. Identidade física única — tentar criar dois `produtos` para o mesmo grão físico sem `(loja_id, bling_id)` distinto deve falhar.
2. OEM por nível — propor OEM de conjunto a partir de OEM de componente deve ser rejeitado por regra em `_shared/aplicacoes/regras_componentes_oem.ts`.
3. Aplicação por geração — aprovar aplicação sem `codigo_oem` + `montadora_origem_id` deve falhar no CHECK `aplicacao_aprovada_com_oem`.
4. Fontes conflitantes — propor campo com duas fontes autorizadas discordantes deve resultar em `status=divergente`, não `aprovado`.
5. Isolamento multi-loja — proposta em loja A não deve aparecer na fila da loja B.
6. Pausa — SKU com `produto_automacao.pausado=true` não deve entrar na fila.
7. Ausência de imagem — publicação informativa sem foto real deve ser permitida com placeholder marcado "imagem ilustrativa".
8. Não vazamento de preço — modo catálogo informativo deve retornar `preco_publico=null` mesmo quando a proposta de enriquecimento sugerir campo preço.
9. Publicação bloqueada — proposta aprovada por agente sozinho (sem revisão humana) não deve mudar `publicado=true`.

Esses testes **não são escritos nesta entrega**. Serão objeto de PR separado, em outra fase, após aprovação do manifesto.

## 12. Métricas reais (não inventadas)

Quando a Skill for ligada, os indicadores a reportar devem vir de contagens reais, não de valores fixos:

- Cobertura de evidências por SKU (fonte + data)
- Pendências por tipo (OEM ausente, aplicação sem geração, imagem faltante)
- Conflitos por tipo (fonte divergente, OEM inconsistente)
- Aplicações homologadas por loja
- Custo de pesquisa por SKU (quando ferramentas pagas forem acionadas)
- Qualidade da indexação (campos `confirmado` / total)

Até lá, qualquer painel que exiba esses indicadores deve mostrá-los como "sem medição" ou "a coletar", não como zero ou valor arbitrário.

---

**Multiplicar conhecimento, não estoque.** Nano Indexa fertiliza. MA Display representa. Nano Lifecycle coordena o ciclo. Porteiro homologa. Conecta.IA integra.
