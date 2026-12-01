# Ordem Mestra 16B — evolução do grid cadastral Bling/Conecta.IA
**Decisão do lojista: 01/12/2026.** Autorizado desenvolver, homologar e ativar em produção a escrita cadastral controlada no sistema existente, sem criar outro pipeline. Complementa a Ordem Mestra 16 e o padrão universal homologado no PR #543.

## Substituição da proibição absoluta
A política de leitura do Bling passa a ter uma exceção estrita para `bling.produtos.alterar`, acionada pelo painel humano, nunca por MCP/LLM direto. O corpo continua validado: não remover allowlist, aprovação versionada, escopo da loja, auditoria, limite, trava, idempotência e reconciliação de tentativa desconhecida. Não criar, excluir, reativar, fundir ou alterar SKU/ID, custo, preço, fornecedor, estoque ou fiscal.

## Fluxo
1. Grid por ID canônico; pesquisa dos três estados (critério 2/3/4) e por EAN; conflitos e histórico pendente bloqueiam. Resolver identidade e evidências antes de propor.
2. Aplicar padrão universal: nome, marca, referências, descrição curta autossuficiente, longa técnica, aplicações por ano inicial/final, intercâmbio e SEO; apenas dados homologados. Proposta versionada por campo, revisão humana autenticada.
3. Ação nova `executar_cadastro_real` no backend de aprovações, somente lojista autenticado da Mobis, opção de servidor `MOBIS_CADASTRO_REAL=1` e porta `BLING_ESCRITA_REAL=1`, liberação vigente por ferramenta no banco. Nunca aceitar opção do corpo do cliente. Um item por proposta no piloto.
4. Revalidar o RPC de aprovação e a identidade antes de iniciar; repetir preflight antes de enviar PATCH mínimo com campos cadastrais permitidos. Verificar resposta e GET posterior.
5. Após confirmação ERP, sincronizar por mesmo ID/loja e apenas campos confirmados; devolver resultado do espelho separado. Se falhar, não repetir PATCH; reconciliar. Não publicar automaticamente.
6. Entregar link do cadastro e relatório real para aceite humano; ampliar individualmente depois.

## Critérios de implantação
- Testes de política, autenticação, autorização por loja e perfil, corpo proibido, mudança após aprovação, histórico, duplicidade e confirmação ERP/espelho; executar suite completa e CI da revisão exata.
- Validar procedência das fontes, liberação de proposta e evidências reais; verificar integração do grid com a nova ação, RLS, concorrência, rollback e deploy das funções existentes. Não ligar flags em produção até os portões serem testados. Não alterar tokens ou escopos genéricos.
- CI001549 permanece bloqueado: dois ativos candidatos, histórico com saldos divergentes e espelho de ID antigo. Aprovação do modelo não homologa o GTIN, OEM ou aplicações. Nenhuma gravação desse SKU até conciliação comprovada.

**Estado:** ordem autorizada pelo lojista. Exceção da política, ação do executor, pré-validação em três estados, grid na Central de Inteligência e sincronização dirigida estão na branch do PR #542. O clique real envia ID, versão e hash e o servidor valida a proposta aprovada. 24 testes unitários locais aprovados (incluindo fluxo completo com portas em memória, não uma escrita real); artefato do assistente regenerado, SHA-256 conferido e enviado. CI da nova revisão, revisão de autorização/concorrência, integração da homologação documental, conciliação definitiva do piloto e teste real ainda pendentes. Nenhuma flag ligada, nenhum deploy ou escrita no ERP nesta etapa.
