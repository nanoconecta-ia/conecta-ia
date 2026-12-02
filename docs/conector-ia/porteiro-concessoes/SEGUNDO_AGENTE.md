# T5 — Claude e segundo agente: autoridade idêntica
Nenhum agente recebe privilégio por nome, fornecedor ou cliente. A identidade é a credencial autenticada e vinculada à loja/lojista. O PR #555 é rascunho; estas instruções descrevem o fluxo candidato, não autorização para uso em produção.

## OAuth
Registrar cada cliente pelo fluxo OAuth do gateway (PKCE, consentimento do lojista, escopo mcp:propor e, se necessário e autorizado, mcp:leitura). Uma sessão e dispositivo distintos para Claude e para o segundo agente. O painel apresenta somente oauth:<uuid> e nome retornados por mcp_agentes_enriquecimento. Não copiar token, refresh token, hash ou credencial de outro agente. Renovação/revogação seguem a política OAuth existente.

## Chave MCP
Criar chave individual no fluxo administrativo de chaves existente, com escopos leitura/propor mínimos, validade explícita e nome distinguível; não reutilizar chave. Guardar o segredo exclusivamente no cliente autorizado; nunca em chat, log, PR ou SQL de fixture. Selecionar mcp:<uuid> no painel. Chave não habilita escrita ERP.

## Concessão
1. Escolher agente e IDs de produtos ativos; selecionar somente campos necessários, lote até 20, cota diária até 100 e validade 15/30/60 min.
2. Conferir prévia de identidade ativa, SKU, Bling ID, alerta de histórico/GTIN e tarefas recusadas. Confirmar exatamente a prévia.
3. Cada agente reivindica a própria tarefa com tarefa_id, produto_id e SKU. Envia proposta com tentativa, fonte e confiança. C0–C4 e pausa/trava são idênticos para as duas credenciais. Nunca alterar preço, estoque, fiscal, custo, ERP ou publicação.
4. Concluir apenas a reserva própria com propostas persistidas ou resultado bloqueado. Revogar concessão/credencial individual. Expiração natural não é revogação humana.
5. Não transferir reserva, tentativa ou identidade entre agentes. Limite diário conta produtos distintos por loja/agente/dia; repetir o mesmo produto não consome nova unidade. Nenhum poder extra pelo segundo agente.

Testes: supabase/tests/mcp_concessoes_lojista.sql (chaves e duas sessões OAuth sintéticas; sem segredos reais). Nenhuma sessão ou chave real registrada nesta etapa.
