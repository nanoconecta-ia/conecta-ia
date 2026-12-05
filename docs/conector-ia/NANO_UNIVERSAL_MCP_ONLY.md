# Nano Universal MCP Only — incremento 1 (PR #578)

Apenas branch de homologação, sem deploy, migração, infraestrutura ou contratação. Ativação opt-in por NANO_MCP_ONLY=1 no runtime de todas as Edge Functions relevantes e VITE_NANO_MCP_ONLY=1 no build LAB. Ausência ou 0 mantém legado; configuração de servidor inválida falha fechada. Variável de frontend não é autoridade de segurança.

O runtime bloqueia chat interno/QR, configuração/teste de provedores, chat alternativo e adaptadores LLM normais e SSE. Preserva perguntas determinísticas do assistente, rotas estruturadas sem LLM, OAuth, fila, Porteiro, S18 e aprovação humana. Remoção de configurações legadas continua possível por rota administrativa; nenhuma chave é apagada automaticamente. O build exclusivo não oferece seletor legado nem formulário de chaves. Não é firewall de rede nem prova de inexistência de cobrança em outras aplicações. Testes somente sintéticos.

Próximos incrementos: executor único transacional por loja (a trava atual é por credencial); registro universal baseado em sessões OAuth reais, sem confiar em nome/modelo declarado; Estúdio responsivo com 12 raízes e estado canônico; testes de colisão/isolamento, troca explícita e homologação de cada cliente. Antigravity/CIMD, Qwen, Kimi, clientes locais NVIDIA/Llama não são homologados por este incremento. Nenhuma troca automática. Manter migrações históricas intactas; nova migração somente via CLI em ambiente descartável. A flag desligada preserva a regressão; reversão não pode reativar inferência em produção sem autorização.
## Incremento 2
A central do Estúdio existente recebe as 12 raízes do contrato canônico e a biblioteca IconeMA; não cria nova rota, nova fila ou novo contexto de execução. O seletor em modo exclusivo filtra a lista do Porteiro por identidade OAuth, sem nomes fixos ou declaração de modelo como prova. A integração de cada cliente permanece pendente.
A rota enriquecimento-fila recusa enfileirar integrado e chave legada em MCP_ONLY, mantendo relatório. conector-mcp recusa chaves legadas quando o runtime exclusivo está ativo. O candidato SQL de exclusividade por loja preserva a função original e seus grants; o CI gera o arquivo com a CLI fixada e aplica-o somente ao Postgres efêmero. S25–S27 disputam produtos distintos, lojas distintas e vencimento. O candidato ainda NÃO é uma migração versionada; o nome produzido pela CLI será usado após a validação. Não habilitar a configuração em produção.

### Exclusividade versionada

A migração `supabase/migrations/20261205113513_mcp_executor_unico.sql` reproduz integralmente o candidato gerado pela CLI Supabase 2.81.3 no CI descartável. O SHA c8ecfa9b5aee9f062b8189eeb6c93abccc3279b7 passou 28/28 casos, incluindo S25–S27. Não aplicada em produção. A política permite somente uma reserva MCP vigente por loja, não impede raciocínio independente em clientes remotos e não autoriza reatribuição de tarefas.

### Fechamento das rotas paralelas

Com NANO_MCP_ONLY ativo, o gateway legado mantém emissão/renovação/descoberta OAuth, mas bloqueia seu plano de dados e executor Windows. O conector-mcp exige sessão OAuth, conserva S18 e permite leitura técnica; somente reivindicar, concluir e propor código, aplicação ou campo técnico sob reserva são mutações externas disponíveis. Demais mutações ficam indisponíveis até integração transacional específica (não removidas). A aprovação humana no painel não muda. S28 e o teste unitário conferem a descoberta e a rejeição direta. Clientes e modelos reais ainda dependem de homologação individual.
