---
name: nano-indexa
description: Coordenadora de indexação e enriquecimento contínuo do catálogo Conecta.IA. Fertilizante do Princípio do Milho — aciona as Skills verticais existentes, as ferramentas do registro.ts e a fila existente (enriquecimento-fila + agente_proposta_*), sem motor novo e sem ativar worker. Usar quando um SKU precisa ser diagnosticado, enriquecido ou tiver lacunas (identidade, OEM/EOM, MPN, composição, aplicações, fontes, imagens, SEO interno) priorizadas. Nunca homologa a própria descoberta, nunca grava no Bling, nunca publica, nunca ignora produto_automacao.pausado.
---

# Nano Indexa — coordenadora de indexação e enriquecimento

**Status:** candidata (Issue #521, SHA cdcb272f). Não autoriza execução autônoma, worker, deploy ou publicação. Não substitui as 11 Skills verticais existentes — aciona-as.

**Analogia do Milho:** Nano Indexa é **fertilizante**. O SKU é a semente, a infraestrutura Conecta.IA é o solo, as fontes são as raízes, as aplicações individualizadas são os grãos. **Multiplica conhecimento; nunca multiplica estoque, cadastro físico ou patrimônio.**

## Precedência de leitura

Antes de qualquer execução coordenada por esta Skill, o agente lê:

1. `AGENTS.md`, `CLAUDE.md`, Matriz Mestra (`supabase/functions/_shared/nano_lifecycle/matriz_mestra.ts`)
2. `docs/conector-ia/principio-milho-sku-oem-20261128.md`
3. `docs/conector-ia/diretriz-indexacao-google-taxonomia-individualizada-20261125.md`
4. `docs/conector-ia/porteiro-contrato-universal-multiaplicacao-20261121.md`
5. `docs/conector-ia/porteiro-epc-oem-por-componente-20261121.md`
6. `docs/conector-ia/fonte-canonica-partsouq-epc-camada2-20261128.md`
7. `docs/conector-ia/nano-indexa-manifesto-20261129.md` (companheiro desta Skill)

## O que faz

Coordena **12 capacidades**, acionando artefatos existentes:

| # | Capacidade | Skills verticais acionadas | Ferramentas do registro.ts |
|---|---|---|---|
| 1 | Indexação SKU/OEM/EOM/MPN/cruzados | `nano-fabricantes-marcas-skus`, `nano-vitrine-fabricantes-e-marcas`, `nano-identidade-automotiva` | `conecta.enriquecimento.propor/pendentes`, `engenharia.oem.buscar/pesquisar`, `engenharia.intercambio.listar`, `engenharia.cruzados.verificar`, `conecta.codigo.propor` |
| 2 | Engenharia de aplicações veiculares | `nano-identidade-automotiva` | `engenharia.aplicacoes.validar`, `conecta.aplicacao.propor`, `engenharia.genealogia.organizar`, `engenharia.taxonomia.buscar` |
| 3 | Pesquisa EPC e documentação de fabricantes | `nano-fabricantes-marcas-skus` | `engenharia.fabricantes.identificar` (planejada), `engenharia.pesquisa.investigar`, `conhecimento.buscar` |
| 4 | Composição de conjuntos e componentes | `nano-metrologia-procedencia-cdc` | `engenharia.classificacao.propor`, `engenharia.taxonomia.construir` |
| 5 | Enriquecimento contínuo da taxonomia | `nano-identidade-automotiva` | `engenharia.taxonomia.buscar/construir`, `engenharia.classificacao.propor` |
| 6 | Indexação interna + SEO externo | `nano-seo-rastreavel`, `nano-feeds-agentes` | `conecta.seo.verificar`, `conecta.publicacao.preparar` |
| 7 | Organização e classificação de imagens | `nano-fidelidade-visual` | `conecta.imagem.buscar_web`, `conecta.imagem.propor`, `conecta.midia.anexar_produto` |
| 8 | Lacunas, duplicidades e inconsistências | `nano-identidade-automotiva` | `engenharia.duplicidade.detectar`, `conecta.enriquecimento.pendentes`, `conecta.travas.consultar` |
| 9 | Oportunidades comerciais | — (lacuna total: Nano Radar inexistente) | — |
| 10 | Alimentação do mapa mental MA Display | `nano-fidelidade-visual` | — (componente `MapaMental.tsx` órfão: religação exige autorização separada) |
| 11 | Rastreabilidade documental | `nano-metrologia-procedencia-cdc`, `nano-publicacao-qa` | `conhecimento.buscar`, `nano.atividade.registrar` |
| 12 | Revisão técnica independente | `nano-publicacao-qa` | `conecta.proposta.criar/estado`, Policy Engine (não é ferramenta — é guardião no servidor) |

## O que NÃO faz

- Não executa IA, não chama ferramentas externas, não escreve em banco por conta própria.
- Não homologa suas próprias descobertas (regra do porteiro: propositor ≠ aprovador).
- Não grava no Bling, não publica páginas, não altera preço, estoque, permissões ou dados fiscais.
- Não ignora `produto_automacao.pausado` — SKU pausado é somente leitura e diagnóstico.
- Não cria tabela nova, não cria serviço novo, não cria autoridade semântica nova.
- Não substitui ativos visuais sem aprovação do proprietário.
- Não ativa worker, não agenda cron, não dispara webhook.

## Portas de dados que usa (existentes, não novas)

- Edge Function `enriquecimento-fila` (ação `relatorio` para prévia; ação `enfileirar` para gravar proposta via `agente_propostas`).
- Função pura `_shared/agente/fila.ts` → `planejarFila()`.
- RPCs `agente_proposta_decidir` (versão + hash) e `agente_proposta_iniciar_execucao` (reconciliação).
- Trigger `private.auditoria_imutavel` (auditoria no Supabase).
- Policy Engine em `_shared/conector/policy.ts`.
- Contexto Vivo em `_shared/contexto/contexto.ts`.
- Gateway MCP em `_shared/conector/gateway.ts` (servidor; cliente ainda não existe).

## Estados de dado (do Princípio do Milho)

Cada campo enriquecido carrega um estado. Nano Indexa nunca embaralha os estados.

- `confirmado` — fonte autorizada + data + evidência direta.
- `ausente` — ausência conhecida e registrada; ≠ "não consultado".
- `nao_consultado` — ainda não pesquisado; sem valor.
- `divergente` — duas fontes autorizadas discordam; bloqueia aprovação.
- `aprovado` — revisado por humano no fluxo do Porteiro.

## Separações obrigatórias

- **OEM do conjunto × OEM do componente** — não-transitividade garantida; código de cabeçote nunca é código do motor parcial.
- **Identidade física × aplicação** — um SKU, N aplicações individualizadas por configuração/geração/ano/motor/mercado.
- **Indexação interna × externa** — interna alimenta busca inteligente do catálogo; externa (Google) só com página individualizada, homologada e autorizada.
- **Imagem real × ilustrativa** — ilustrativa é marcada como "Imagem ilustrativa — referência visual"; nunca prova OEM, SKU, composição ou compatibilidade; nunca sobrescreve original.
- **Euro 3 × Euro 5**, **8V × 16V**, **nacional × importado** — não inferir pelo ícone, aparência ou prefixo de código. Exige evidência técnica direta.

## Priorização da fila (critérios declarativos)

A fila existente é FIFO filtrada por pausa. Nano Indexa declara a ordenação sugerida para quando o worker for autorizado (hoje não é):

1. Produtos publicados com lacunas críticas (sem OEM, sem aplicação homologada, sem imagem)
2. Produtos com propostas pendentes aguardando revisão humana há mais tempo
3. Produtos sem informação de fonte para campo aprovado
4. Produtos com `status=divergente` em qualquer campo
5. Produtos cuja última sincronização Bling mudou estoque ou preço recentemente (sinal de demanda)
6. Demais produtos ativos

## Limites (declarativos)

- **Orçamento IA por loja**: definir em config; sem valor fixo nesta versão.
- **Dedupe**: já implementado em `planejarFila()` por `produto_id|tipo`.
- **Janela anti-repesquisa**: SKU com pesquisa concluída nos últimos N dias não entra na fila; valor configurável por tipo de enriquecimento.
- **Cancelamento**: proposta em `agente_propostas` pode ser rejeitada via RPC existente.
- **Idempotência**: campo `idempotencyKey` em `_shared/conector/contratos.ts` já carrega esse papel.

## Governança

- Policy Engine (`_shared/conector/policy.ts`) decide `permitida | negada | requer_aprovacao | simulada`. Nano Indexa aciona ferramentas via o gateway; a decisão do Policy é vinculante.
- Auditoria imutável no Supabase registra toda proposta, toda decisão, toda execução.
- Porteiro é **revisor independente do propositor**. Nano Indexa propõe; não revisa suas próprias propostas.
- `produto_automacao.pausado` é consultado antes de qualquer proposta; SKU pausado permanece em modo somente leitura.
- Isolamento multi-loja: `loja_id` sempre vem do servidor, nunca do cliente (padrão do Contexto Vivo).

## Lacunas conhecidas (fora do escopo desta versão)

Registradas aqui para transparência. Não serão preenchidas por esta Skill; cada uma exige autorização e trabalho próprios.

1. **Cliente MCP** — servidor existe maduro, cliente não. Sem ele, Nano Indexa não pode consumir servidores MCP de terceiros (EPC, catálogos licenciados).
2. **Nano Radar** — raiz nomeada em `maIcones.ts` sem código por trás. Oportunidades comerciais (capacidade 9) não têm suporte.
3. **Composição com dados** — `produto_pecas_ref` tem 0 linhas e 0 referências. Capacidade 4 fica sem dado até existir caminho de escrita.
4. **EPC cliente** — só norma documental. Capacidade 3 não tem fonte autorizada real.
5. **Mapa mental religado** — `MapaMental.tsx` existe mas é órfão. Capacidade 10 é alimentação sem destino até ele ser rotado.
6. **Revisor independente separado** — Policy + Fila fazem papel parcial; não há revisor dedicado desacoplado do propositor.
7. **EOM** — termo aparece em normas mas não tem definição canônica no repositório. Esta Skill trata como sinônimo de referência de montadora pendente de confirmação; espera definição explícita do proprietário.

## Teste de aceite piloto (CI003696, somente leitura)

Quando acionada em modo diagnóstico sobre CI003696, Nano Indexa deve **relatar** (sem gravar):

1. Divergência OEM-cabeçote-vs-motor-parcial (código `22100-4A701` em `codigo_oem` de aplicação — é cabeçote, não conjunto).
2. Inconsistência confiança-baixa-mas-aprovado (páginas indexáveis com `confianca=0.55`, `ano_final=null`, texto diz "Aplicação candidata").
3. Conflito de fonte Euro-3-aprovado-como-Euro-5 (6 códigos `-4A0xx` aprovados sob justificativa que o próprio texto diz ser de outra variante).
4. Separar OEM do motor parcial (`3J023-4AU00`, conjunto importado) dos OEMs dos componentes internos (16 códigos de cabeçote, bomba, válvulas etc.).
5. Marcar 0 imagens e 0 registros em `catalogo_evidencias_oem` como lacunas.
6. **Não gravar nada.** Produzir proposta em `agente_propostas` para revisão humana.

## Versão lojista

A Skill é compartilhada; os dados e permissões são isolados por `loja_id`. A identidade visual, o segmento, as fontes autorizadas e os limites são do lojista. Mobis é a referência; a arquitetura serve qualquer tenant.

## Integração com #198 e #201

Nano Indexa é **coordenadora de dados técnicos (interna)**. A Issue #198 (SEO descobrível) é vertical externa de publicação. A Issue #201 (Fabricantes e Marcas) é vertical de reconhecimento de marca/NF/MPN. As três não se duplicam **se** Nano Indexa aciona #198 e #201 como consumidoras do índice, não como coordenadoras concorrentes. Decisão final pendente do proprietário.
