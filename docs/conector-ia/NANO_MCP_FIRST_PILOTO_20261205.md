# Nano MCP First — piloto isolado (2026-12-05)

Base: 1ca30c50d83103fe2f7095a734c8a657954e3b84 (PR #575 já incorporado). Sem alteração de produção, merge ou deploy. Flag de build VITE_NANO_MCP_FIRST=1 somente em homologação; desligada por padrão. Reversão: desativar a flag ou reverter os commits do piloto.

## Entrega inicial
Modo prioritário MCP quando a flag estiver ligada; consulta exata de SKU ativo no espelho com JWT/RLS, confirmação individual do lojista, seletor de autorização existente, nova verificação imediatamente antes do envio e reutilização da edge enriquecimento-fila com acao=enfileirar_mcp, escopo=selecionados e limite=1. Aceita somente OAuth; não transfere reserva, não reinvia automaticamente, não chama provedor de inferência e não grava Bling. O servidor continua responsável pela autorização, elegibilidade e atomicidade. O modo interno legado permanece separado como opção explícita; a interface antiga fica intacta com a flag desligada.

Histórico inicial: tarefas persistidas e atividades externas do produto, apresentados separadamente. Resumos do agente não são provas de conclusão; não há associação garantida de resumo a uma tarefa. Não é chat livre nem ativação remota de ChatGPT.

## Gates antes de publicação
- Executar testes unitários, build, regressões de chat, gateway, OAuth, fila e concorrência.
- Testar interface com flag ligada, desktop/celular, autorização expirada, troca de agente (confirmação deve ser anulada), SKU ausente/duplicado, bloqueios e falha de rede; sem dados reais nem deploy.
- Homologar um produto real somente após autorização específica e prova de OAuth/consumo do agente; o teste não deve executar produção neste PR.
- Confirmar correlação por tarefa/tentativa/request_id do histórico em uma etapa posterior. Não criar uma fila paralela.
- Validar capacidade de recebimento MCP Events do cliente. OAuth não inicia uma conversa remota; fallback é consumo explícito da fila. Sem QR Code no fluxo MCP.
- Validar as travas do Porteiro, ausência de acesso externo a preço/estoque/custo/fornecedor e ausência de escrita ERP, publicação e autoaprovação.
- Exigir aprovação específica para merge e deploy. Não ativar a flag em produção neste PR.

A interface é incremental: ainda faltam chat livre MCP, lotes, histórico por tarefa e homologação ponta a ponta. Não declarar o Nano integralmente homologado.
