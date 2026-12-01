# Porteiro: cadastro técnico, comunicação e SEO com Bling como mestre
Complemento da Ordem Mestra 16 e Issue #541. Sem deploy, sem alteração de permissões.

## Fluxo obrigatório
1. Auditar identidade real por loja + ID Bling, incluindo excluídos/inativos, SKU e GTIN. Resolver duplicidade com evidência fiscal e física; não escolher automaticamente.
2. Pesquisar fontes técnicas por código OEM/EOM, MPN, EAN, fabricante e aplicação. Identificar kit versus componente individual. Homologar medidas, material, composição, geração, motor, anos, restrições e imagens por evidência. Não inferir dado fiscal.
3. Construir pacote versionado existente, com revisão por bloco e campo. A projeção de texto consome exclusivamente fatos públicos homologados recuperados pelo servidor; não aceitar status de aprovação declarado pelo agente. Não copiar notas, custos, fornecedor privado ou credenciais para textos públicos.
4. Usar executor e allowlist existentes para proposta por ID canônico, antes/depois, aprovação exata e leitura de confirmação. Preservar SKU interno, estoque, preços e fiscal. Não sobrescrever descrições válidas sem revisão.
5. Reutilizar sincronizador Bling: exigir leitura de detalhe por ID após escrita; não confiar só em SKU nem aguardar passivamente a janela periódica. Conferir ID, loja, situação e conteúdo no ERP e no espelho. Divergência mantém publicação bloqueada.
6. Publicação e indexação somente por fluxo existente, após verificação completa, inclusive direitos de imagem.

## Destino dos dados
| Dado | ERP Bling | Conecta |
|---|---|---|
| Nome, marca, GTIN | Campos existentes | Espelho do ERP |
| Descrição curta comercial/PDV | descricaoCurta | descricao_curta |
| Ficha técnica, referências OEM/MPN, aplicações comprovadas, composição, restrições | descricaoComplementar legível | descricao_complementar + relações estruturadas homologadas |
| Dimensões e peso comprovados | Campos existentes, unidade conferida | Espelho |
| Categoria | Categoria ERP homologada | Ponte para taxonomia técnica |
| SEO | Nome e descrições pesquisáveis; campos nativos SEO ainda a verificar | Metatítulo, descrição, palavras-chave e ofertas por aplicação aprovadas |
| Imagens | Somente via fluxo de mídia autorizado | Galeria, direitos, alt e origem |
| Fiscal, compras, custo, fornecedor | ERP e XML; fluxo segregado | Auditoria privada com permissão específica |

Não criar campo nativo OEM, MPN ou SEO fictício. Confirmar o contrato oficial da API e o suporte da conta antes de mapear novos campos; não usar o SKU interno para substituir código externo. A ficha técnica textual no ERP não substitui o grafo estruturado, que precisa manter evidências e relações por aplicação.

## Entrega incremental
- Módulo puro `pacote_cadastro/projecao_texto.ts`: gera candidatos de nome, descrição curta e complementar e metadados SEO de fatos públicos recebidos; indica lacunas; não valida a autenticidade das fontes sozinho.
- Conferência pura de leitura ERP/espelho dos três campos textuais, mesma loja/ID ativo. Não autoriza publicação.
- Testes sintéticos. Ainda não há integração desse módulo ao handler de pacote, revalidação de aprovação no servidor, execução por ID canônico, sincronização imediata por ID, mapeamento SEO nativo ou deploy. Reutilizar Ordem Mestra 16, não criar outro pipeline.
- CI do commit anterior do PR #542: 4/6 workflows aprovados, 2 falhas em geração de artefatos autocontidos. Regenerar artefatos pelo script oficial e repetir CI antes do merge. Não dispensar os checks.
