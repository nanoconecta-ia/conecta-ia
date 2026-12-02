# Ordem mestra — concessão MCP pelo lojista (Tarefas 1 e 2)
Base imutável: main 09deefc7a80a1b4992ec5d5eaa89ecb33232354b; branch independente de #554.
Status: candidata, NÃO homologada, nenhum SQL aplicado. Pausa antes da Tarefa 3.
Referências abaixo são linhas da base, não dos arquivos alterados.

## Mapeamento da base
| Fluxo | Arquivo:linha | Constatação |
|---|---|---|
| Tarefa persistente | supabase/migrations/20261013000004_enriquecimento.sql:7-20 | loja_id, produto_id, tipo, status, lease, tentativas. |
| Enfileiramento administrativo | supabase/functions/enriquecimento-fila/index.ts:34-48 | JWT getUser, pode_administrar_loja, seleção/confirmar; chama helper. |
| Vincular tarefa MCP | supabase/functions/_shared/agente/fila_plugin_mcp.ts:41-85 | Seleção de 1 a 50; cria mcp:cadastro ou converte integrada nunca reivindicada com CAS; associa agente/autor/data. |
| Identidade autenticada | supabase/functions/_shared/conector/gateway.ts:131; supabase/functions/_shared/agente/fila_plugin_mcp.ts:24-28 | mcp:ID da chave ou oauth:ID da sessão, nunca nome informado pelo agente. |
| OAuth | supabase/functions/_shared/pair/oauth.ts:87,104,107 | Cliente autenticado, challenge, troca e refresh; sessão distinta por consentimento; não registrar hashes/tokens. |
| Policy Engine | supabase/functions/_shared/conector/despacho.ts:39-57; policy.ts:8-35 | Permissão por ferramenta, origem, escopo e risco antes do handler. |
| Consulta fila | supabase/functions/_shared/conector/dados.ts:74-104 | elegibilidade preliminar, não é autorização; tarefas na_fila podem ser integradas. |
| Reivindicar | supabase/functions/_shared/conector/handlers.ts:210-213; supabase/migrations/20261202014500_mcp_reserva_individual.sql:13-95 | tipo mcp:cadastro, loja/tarefa/produto/SKU, credencial, vínculo lojista, trava/pausa, lock, tentativa e lease. |
| Seletor | supabase/migrations/20261202014500_mcp_reserva_individual.sql:98-114 | lista identificadores e nomes de credenciais válidas com propor; não cria concessão. |
| Propor | supabase/functions/_shared/conector/handlers.ts:227-229; supabase/functions/_shared/agente/fila_plugin_mcp.ts:97-105; supabase/migrations/20261202014500_mcp_reserva_individual.sql:154-192 | mcp_propor_reserva valida reserva; ainda admite proposta avulsa na ausência de tarefa aberta. |
| Atribuição | supabase/migrations/20261202014500_mcp_reserva_individual.sql:116-151 | mcp_tarefa_id, mcp_tentativa e mcp_agente nas três tabelas técnicas. |
| RPCs técnicas | supabase/migrations/20261018000008_agente_propoe_e_imagens.sql:26,37,46 | enriquecimento_propor, codigo_propor, aplicacao_propor; dados pendentes. |
| Concluir | supabase/functions/_shared/conector/handlers.ts:215-218; supabase/migrations/20261202014500_mcp_reserva_individual.sql:194-223 | exige tentativa própria e evidência pendente; não homologa produto. |
| Encerramento explícito | supabase/migrations/20261202014500_mcp_reserva_individual.sql:225-247 | lojista encerra pendente ou vencida; não transfere reserva ativa. |
| Auditoria | supabase/functions/_shared/conector/despacho.ts:29-37 | agente_chamada_registrar; entrada original podia conter texto livre. |
| Bling | supabase/functions/_shared/conector/identidade_bling.ts:11-63 | auditoria de leitura por SKU/status/ID/GTIN; não autoriza escrita. |
| Painel | painel/src/paginas/Catalogo.tsx:410; painel/src/componentes/EnriquecerCatalogo.tsx:72-90; painel/src/paginas/Fila.tsx:130-158 | botão, seletor, pedido direto enfileirar_mcp. |
| Engenharia | supabase/functions/_shared/conector/handlers.ts:181-196 | duplicidade, cruzados, aplicações, OEM, intercâmbio, bula, consultas existentes. |

Produção (SELECT administrativo em 02/12/2026): 125 tarefas, zero tipo MCP, zero tarefas vinculadas a agente; nenhuma tabela de concessão. Sessões registradas: ChatGPT 54 (0 aptas a propor), Claude 2 (0), Google Antigravity 3 (1). Estado momentâneo, sem inferir que o segundo agente seja Antigravity. Nenhum identificador de cliente secreto, token ou hash exportado. RPCs observadas: mcp_agentes_enriquecimento, mcp_chave_criar/revogar/validar, mcp_reservar_tarefa_individual, mcp_propor_reserva, mcp_concluir_reserva, mcp_encerrar_tarefa, mcp_contexto_dispositivo_ler/gravar, mcp_eventos_autorizado/credenciais/enfileirar_entregas, enriquecimento_propor.
Não existiam: concessão separada vigente/expirada/revogada, quota diária por agente, lista exata de prévia transacional, autorização renovável, verificação Bling obrigatória na entrada e em cada reserva/proposta, proibição SQL da proposta avulsa. Identidade OAuth é da sessão, não estável entre novos consentimentos; refresh na mesma sessão não transfere concessões, novo consentimento exige nova seleção. O fluxo de decisão humana por versão exata das propostas técnicas precisa de revisão específica; não presumir que o botão por ID de enriquecimento faça compare-and-swap da versão.

## Candidata T2
- Três tabelas privadas (concessões, alvos tarefa+produto, consumos por dia). RLS sem acesso cliente. Novas RPCs só service_role; nenhum grant existente ampliado. Cliente chama Edge mcp-concessoes, JWT e papel lojista, IDs e escopo explícitos. Concessão por sessão/chave, loja e usuário; válida 15/30/60min, limitada pela credencial real.
- Limite de 5 produtos por confirmação (decisão conservadora por custo/latência de consultas Bling); até 50 distintos/dia por identidade, fuso America/Sao_Paulo. Repetição não aumenta consumo. Uma concessão vigente por agente; renovação explícita após revogar/expirar. Prévia não grava. Confirmar reconsulta Bling e recalcula a mesma lista no SQL; mudanças abortam. Reivindicar/propor revalidam Bling na Edge e SQL revalida concessão, credencial, identidade, trava, pausa e duplicidade no espelho. Chamadas no mesmo instante que revogação são serializadas por loja na candidata.
- Revogar encerra tarefas ainda não reivindicadas; reivindicar é considerado início. Pesquisa já reivindicada perde autorização de propor/concluir, preserva histórico. Não há um estado separado de "reservada mas ainda não iniciada"; se for exigido, precisa modelar início explicitamente.
- T2 permite somente peso/dimensões e OEM candidato, com fonte não vazia e confiança numérica. T3 vai exigir prova primária, contraindicação, cruzamento individual e bloqueios de SEO/versão. NÃO liberar uso real até T3 e demais critérios. Gateway aplica guarda adicional depois da Policy Engine; não altera policy.ts. Outros caminhos de proposta MCP são recusados nesta candidata, inclusive versionada, mídias e atividade, até escopo futuro aprovado. Chat/lojista continuam com policy existente. A antiga ação enfileirar_mcp fica recusada, evitando criar novas tarefas por rota legada.
- Tela ConcessaoMcp, dentro de EnriquecerCatalogo e Fila, exige prévia, seleção de campos, validade, limite e confirmação exata, com lista/revogação. Nenhum dado entra no contexto sincronizado.
- Rollback restritivo preserva concessões/auditoria, suspende criação e encerra tarefas vinculadas. Não é restauração destrutiva integral nem reabertura de caminho avulso; reinstalação permite novas autorizações, nunca revive antigas.
- SQL candidato em docs, deliberadamente fora de supabase/migrations; não aplicado em ambiente algum. CLI e schema versionado só após revisão do SQL. Testes SQL propostos também fora do runner. CI atual poderá falhar por mocks/fixtures antigos que ainda esperam autorização implícita; atualizá-los antes de declarar verde. Compilação painel + 3 testes unitários locais aprovados. Sem homologação SQL/Edge real. Não mergear/publicar.

## Próximas etapas (aguardar OK)
T3 contrato verificável de evidência, OEM, contraindicação, cruzamentos, SEO, aprovação exata. T4 localizar e validar ativos 3D e vínculos de taxonomia; maIconesRealistas.ts identificado, sem alterações. T5 cadastro/isolamento de segunda identidade por mesma política, sem privilégios extras. T6 testes completos e CI, incluindo concorrência e revogação, revisão de todas as vias de escrita, regressões do painel e testes ao vivo isolados com Bling mock. Acesso real do segundo agente não comprovado. Nenhuma mudança no #554 ou produção.
