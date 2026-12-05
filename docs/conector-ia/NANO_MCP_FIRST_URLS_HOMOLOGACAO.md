# URLs canônicas para homologação MCP (PR #578)

Modo desativado por padrão. Não criar túnel, DNS, endpoint ou infraestrutura externa a partir deste documento. Não aplicar configuração no projeto Mobis de produção.

## Contrato de configuração
Configurar os três valores juntos, nos dois runtimes Edge de uma **stack local descartável**, com PAIR_AMBIENTE=sintetico. Os exemplos .example são reservados e não são endpoints existentes.

```dotenv
PAIR_AMBIENTE=sintetico
MCP_HOMOLOGACAO_URL=https://mcp.example/functions/v1/conector-mcp
MCP_HOMOLOGACAO_EMISSOR=https://auth.example/functions/v1/conecta-gateway/oauth
MCP_HOMOLOGACAO_PAINEL=https://painel.example/conecta.html
```

SUPABASE_URL permanece o endereço interno da stack (loopback ou Kong local), nunca a URL pública do túnel. A aplicação do painel de teste deve usar exclusivamente o banco/Auth descartáveis; as variáveis acima não alteram a configuração do cliente do painel e não provam isolamento de rede. Segredos OAuth, JWT e service_role devem ser exclusivos do ambiente de teste, nunca copiados da produção.

Os dois gateways usam a mesma função urlsMcp. Sem os três overrides, preservam-se exatamente as URLs anteriores e o painel legado. Um override parcial, modo diferente de sintético, SUPABASE_URL remoto, destino de produção conhecido, URL não canônica, query/fragmento/credenciais ou HTTP fora de loopback são recusados. O recurso MCP e emissor mantêm os caminhos /functions/v1/conector-mcp e /functions/v1/conecta-gateway/oauth. O painel termina em /conecta.html. A entrada das Edge Functions mantém a resolução de caminho curto existente; não se confia em Host/X-Forwarded-Host para decidir URLs.

## Requisitos para um futuro transporte (não autorizado nesta etapa)
O proxy/túnel deve preservar os caminhos canônicos e entregar as rotas existentes de descoberta, registro, autorização, token e revogação, bem como o painel de consentimento. A adequação de caminhos diferentes, incluindo descoberta na raiz /.well-known, necessita de validação específica do transporte/roteamento. Não anunciar metadados públicos com URL interna. Não encaminhar interfaces administrativas, storage ou API do banco indiscriminadamente. Nenhum proxy ou túnel foi provisionado pelo código desta entrega.

A validação exata de resource, PKCE, consentimento, escopos, renovação, revogação, S18 e Porteiro não é relaxada. Os testes com URLs .example usam Requests em memória e não acessam esses hosts. A homologação real depende de elegibilidade das contas e aprovação separada do transporte.

## Verificação
- urls_homologacao.test.ts: legado, configuração completa, recusa de produção/ambiguidade e loopback.
- oauth.test.ts: discovery com URL canônica, host encaminhado ignorado, consentimento isolado e rejeição de audiência divergente.
- CI: artefato autocontido, testes de funções/banco e suíte integrada Nano (25 testes).
- Sem alterações de schema, fila, RLS, ERP ou políticas de escrita.
