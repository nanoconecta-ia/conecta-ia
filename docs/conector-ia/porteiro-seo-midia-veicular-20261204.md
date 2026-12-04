# Porteiro — SEO técnico e mídia veicular

Status: contrato normativo proposto, não implantação. Regras PORTEIRO-SEO-TECNICO-001 e PORTEIRO-MIDIA-VEICULAR-001.

## Mídia veicular
Exigir fotografia real da geração e mercado comprovados, veículo completo, fundo branco #FFFFFF, sem pessoas, cenários ou marcas-d'água; fonte rastreável e direito de uso verificável. Perspectiva frontal 45 graus preferencial. Logo separado. Reutilizar mídia homologada por identidade veicular, respeitando tenant e licença. Ausência de foto mantém foto_pendente e placeholder; não bloqueia enriquecimento técnico nem altera a exceção MOBIS existente. Foto inadequada não pode ser aprovada nem publicada. Metadados declarados pelo agente não constituem prova de inspeção visual.

## SEO técnico
Gerar título, H1, descrição, slug, ALT e canonical a partir de dados homologados; Product, Offer e BreadcrumbList coerentes com conteúdo público real. Não inventar OEM, GTIN, aplicação, preço ou disponibilidade. Um produto mestre por identidade física, sem duplicar estoque por aplicação. Canonical para página mestre quando conteúdo duplicado; páginas por aplicação somente com conteúdo próprio comprovado. Sitemap inclui somente URLs públicas canônicas elegíveis; excluir rascunhos, rotas administrativas, excluídos e aplicações não comprovadas. Noindex não substitui autenticação. Não expor dados privados.

## Integração e aceitação
Aplicar validação no servidor/Porteiro antes da aprovação e publicação; agentes apenas propõem. UI mobile com cartões, ícones, motivos de bloqueio, fontes e status. Preservar todas as travas, aprovação humana e isolamento por loja. Sem escrita automática no Bling.

Testes obrigatórios: foto branca válida, fundo inadequado, geração errada, fonte/licença ausente, foto ausente, metadados falsos, isolamento tenant, produto excluído/pausado/duplicado, aplicação não comprovada, canonical, sitemap, schema e responsividade mobile. OC1224 é piloto documental: IDs 15953412836 e 16275882008 divergem; não reativar ou consolidar automaticamente. Não usar dados do piloto como homologação de aplicação. Sem merge, deploy ou ambiente Supabase pago nesta etapa.

Complementa [norma de imagens](porteiro-ferramentas-firecrawl-imagens-20261119.md) e [cadastro sem foto](mobis-cadastro-sem-foto-todos-skus-20261119.md).