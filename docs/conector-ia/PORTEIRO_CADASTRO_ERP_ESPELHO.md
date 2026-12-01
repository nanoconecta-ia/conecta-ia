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

## Intercâmbio de marcas e aplicações cruzadas — complemento do lojista
- Pesquisa obrigatória por OEM, MPN, EAN, especificação e versão do veículo; consultar `engenharia.intercambio.listar`, `engenharia.cruzados.verificar`, `engenharia.compartilhamento.sugerir` e `engenharia.aplicacoes.validar`. Reutilizar grafo existente. Motor compartilhado é pista, não comprovação.
- Cada relação deve ser direta e tipada (referência cruzada, equivalência validada, substituto homologado), com marca + código externo, escopo (kit ou componente), especificações, fontes independentes e revisão humana. Não fundir marcas concorrentes nem usar códigos de concorrentes como MPN da peça em estoque.
- Descrição complementar no Bling contém aplicações e intercâmbios homologados com rótulos explícitos. Espelho conserva a descrição e o grafo técnico por ID. Busca técnica pode localizar por códigos equivalentes/substitutos homologados, sem anunciar o produto como fabricado pelo concorrente; metatítulo, marca comercial e filtros de fabricante da vitrine mantêm a marca real. Referência cruzada isolada não autoriza substituição. Candidatos pendentes ficam fora de texto publicado, SEO e aplicações.
- A projeção pura recebe intercâmbios diretos previamente homologados pelo servidor; exige evidências identificadas e gera seção textual e índice técnico candidato separado. A independência real de fontes e a autenticidade da aprovação ainda exigem integração server-side; a função pura não as comprova.
- Piloto D4CB: OEM 22321-4A000 é referência do parafuso individual. Candidatos de jogos: Ajusa 81045800, Victor Reinz 14-55072-01, Takao PCHY25DA, Frontier 71548. Confirmar composição, medidas/rosca/arruelas, fabricante e aplicação do jogo exato antes de homologar. Kia Sorento BL 2.5 CRDi D4CB, Hyundai H-1/Starex e Porter II ampliam investigação além de HR e K2500. Não aplicar Euro V globalmente nem extrapolar faixa de anos.
- Fontes de pesquisa (não homologação automática): https://www.trodo.com/bolt-kit-cylinder-head-ajusa-81045800 ; https://www.kmotorshop.com/en/article-detail/view/69012/cylinder-head-bolt-set-14-55072-01-victor-reinz-22321-4a000-18x-t40361-00-115k03 ; https://www.conexaobrasilautopecas.com.br/pchy25da-parafuso-de-cabecote-jg-hr-2-5-16v-2011-a-2020-sorento-2-5-16v-2002-a-2010-k2500-bongo-2-5-16v-2011-a-2016-takao ; EPC Kia Sorento: verificar por versão/motor, sem guardar VIN de terceiros.
- Testes de aceitação: mesma referência OEM em marcas diferentes sem mescla; concorrente apenas candidato não entra na busca pública; aplicação Sorento validada individualmente; motor D4CB com geração diferente não propaga equivalência; SEO mantém marca real; publicação e ERP bloqueados até validação.

## Autorização de evolução da política Mobis — 01/12/2026
O lojista confirmou desenvolver escrita cadastral controlada e conciliação do mestre, sem alteração fiscal/comercial, estoque, criação, reativação, exclusão ou mescla automática. Esta autorização é para desenvolver e homologar, não substitui aprovação autenticada de uma versão/hash de proposta.
- `cadastro_controlado.ts` e testes: contrato puro de pré-validação, com allowlist fechada de nome, marca, GTIN, descrições, categoria existente e medidas comprovadas. OEM e cruzamentos homologados somente no texto estruturado permitido e grafo técnico; campo nativo não confirmado continua indisponível.
- Pré-condições: um ativo inequívoco, mesmo ID do espelho, históricos sem saldos pendentes, evidências documentais e revisão vinculada à loja, produto, versão/hash e valores exatos. A prova real de origem, aprovação autenticada e vigência exige backend.
- A trava absoluta de `mobis_politica.ts` permanece em vigor. Não passar booleanos do agente para liberá-la. Antes de qualquer alteração de política ativa, implementar revisão persistente autenticada, revalidação no executor (incluindo concorrência/duplicidade, leitura imediatamente anterior, liberação por ferramenta e emergência), confirmação por ID e sincronização dirigida do espelho com divergência bloqueante; validar RLS, auditoria e rollback. Não permitir edição por MCP direto.
- CI001549 continua bloqueado por dois candidatos ativos, espelho antigo e saldos históricos divergentes. Não selecionar ID canônico automaticamente, copiar GTIN nem transferir saldos. A revisão fiscal/estoque deve ser segregada.

## Pré-execução no backend de aprovações
A ação `preflight_cadastro` de `conector-aprovacoes` recebe somente o ID da proposta, com sessão humana autenticada e loja verificada. Usa `agente_proposta_validar` para conferir aprovação vigente e exige um único item. Lê o espelho por loja + produto_id e consulta o Bling por SKU exato e por ID, confirma situação ativa, saldo dos históricos, GTIN e valores anteriores. Não consome tentativa e sempre retorna escrita_liberada=false. Não integra ainda a revisão documental persistente, alteração da política absoluta, execução real, conciliação de estoque ou sincronização pós-escrita. Três testes unitários locais passaram em 01/12/2026; não houve chamada real da nova ação, nem alteração de produção. A interface visual da ação permanece pendente.

## Portabilidade multicanal e períodos de aplicação — revisão do lojista 01/12/2026
- **descricaoCurta**: texto comercial principal autossuficiente, sem HTML obrigatório; produto, marca física, conteúdo, referências próprias/OEM/EAN homologadas, restrições e todas as aplicações homologadas com montadora, modelo, versão, motor, mercado e início/fim. Não pressupor que o canal exporta a descrição complementar. Limite interno do piloto 2000 caracteres, não é limite universal do Bling; se exceder, revisar por canal, nunca truncar silenciosamente.
- **descricaoComplementar**: ficha técnica detalhada, composição, especificações, códigos homologados, intercâmbio direto rotulado, restrições e as mesmas aplicações com intervalo. Projeção adicional em texto simples para canal que recusa HTML. Não incluir investigações, fontes privadas, estoque, custos ou dados fiscais internos.
- Aplicações precisam de início e fim documentados por versão e mercado; campo desconhecido ou fonte conflitante permanece em investigação, fora dos textos comerciais e SEO. Período de catálogo não é data de fabricação. Não substituir fim ausente pelo ano atual. Intervalos concorrentes não são prova do produto físico. A nova projeção recebe estrutura com anos inteiros e referências a evidências, exclusivamente de registros homologados pelo servidor; a validação pura não comprova autenticidade nem independência da fonte.
- Mercado Livre e Shopee usam descrição curta segundo documentação de exportação; TikTok Shop pode priorizar complementar, Tray/Loja Integrada/VTEX possuem mapeamentos próprios. Verificar integração, categoria, atributos de compatibilidade, limites, imagem, vínculos e configurações antes da exportação; não publicar automaticamente nem criar anúncio por engano. Referências: https://ajuda.bling.com.br/hc/pt-br/articles/360036756914-Como-cadastrar-produtos ; https://ajuda.bling.com.br/hc/pt-br/articles/4414523068055-Exporta%C3%A7%C3%A3o-de-produtos-para-o-Mercado-Livre ; https://ajuda.bling.com.br/hc/pt-br/articles/4414423105815-Exporta%C3%A7%C3%A3o-de-produtos-para-a-Shopee .
- Cinco testes da projeção revisada passaram localmente. Sem deploy, sem gravação no ERP, sem exportação multicanal. Ainda faltam integração server-side das aplicações e validação por canal.
