# Padrão universal de cadastro ERP e portabilidade multicanal — Mobis
**Versão 1.0 — 01/12/2026.** Modelo de ficha aprovado pelo lojista; aplicável a todo cadastro novo e revisão de produto existente. A aprovação do modelo não homologa automaticamente dados de produtos, nem concede permissão de escrita, publicação ou exportação. Regras vigentes do Policy Engine, Ordem Mestra 16 e portões de identidade/aprovação prevalecem.

## Identidade e rastreabilidade
- Bling é mestre cadastral e físico/fiscal; chave `loja_id + bling_id`. SKU interno preservado; MPN, OEM/EOM, GTIN e código do fornecedor são referências distintas, com fonte e escopo.
- Buscar ativo, inativo e excluído; conciliar por ID, embalagem/documentação, notas de origem e histórico. Não mesclar ou reativar automaticamente; conflitos bloqueiam escrita. Não alterar preço, custo, estoque, tributação, documentos fiscais ou relações de compra pelo enriquecimento.
- Marca comercial real, montadora de aplicação e marca concorrente são distintas. Um produto físico pode ter N aplicações e ofertas sem duplicar estoque.

## Dois campos nativos do Bling
| Campo | Conteúdo |
|---|---|
| `descricaoCurta` | Texto comercial autossuficiente, preferencialmente simples, com produto, marca real, composição, especificações essenciais, referências homologadas e compatibilidade por modelo/versão/motor/mercado/início/fim. Restrições indispensáveis. |
| `descricaoComplementar` | Ficha técnica longa, composição inclui/não inclui quando comprovada, medidas e material, referências próprias/OEM com escopo, relações de intercâmbio rotuladas, aplicações detalhadas e orientações/restrições documentadas. Texto legível mesmo sem layout. |
- Nome, marca, GTIN, peso, dimensões, unidade e categoria nos campos nativos existentes, quando comprovados. Não inventar campos nativos SEO/OEM nem copiar código interno como referência de fabricante.
- Quando a peça não tem aplicação veicular específica (p.ex. consumível universal), registrar escopo universal comprovado e restrições; não inventar lista de veículos ou anos. Para aplicação veicular, datas inicial e final devem indicar intervalo de catálogo por versão e mercado, não datas presumidas de fabricação. Se final ou início desconhecido, manter candidato fora de alegações de compatibilidade.
- Limites dependem do canal; nunca truncar compatibilidade ou orientação essencial silenciosamente. Metadados SEO e relações estruturadas complementam, não substituem, os dois campos ERP.

## Pesquisa e intercâmbio
Para cada produto, verificar referências OEM/EOM, MPN, GTIN, composição, especificações, fabricantes concorrentes e aplicações cruzadas quando pertinentes. Diferenciar referência cruzada, equivalência validada e substituto homologado. Exigir evidência direta por relação e por aplicação, com versão, mercado, motor, anos e restrições pertinentes. Motor compartilhado, código de componente, foto ou anúncio semelhante não prova identidade do kit. Candidatos não entram em texto comercial, SEO, filtros públicos ou atributos de compatibilidade como fatos. Marca concorrente nunca substitui a marca do produto. Dados privados e fiscais não entram em descrições públicas.

## Canais
Reaproveitar cadastro nativo Bling no Conecta, PDV, lojas virtuais e marketplaces (Mercado Livre, Shopee e outros). Conferir configuração da integração, qual descrição ela exporta, formato, categoria, atributos de compatibilidade, limites, direitos de imagem, SKU e vínculo do anúncio. Usar texto simples quando HTML não é aceito. Não criar anúncio ou liberar preço/estoque/checkout automaticamente. Exportar só para canal conectado, autorizado e com dados homologados. Foto real e direitos conferidos; sem foto aplicar política vigente sem inventar imagem.

## Aceite operacional
1. Identidade inequívoca e histórico preservado.
2. Fatos e fontes homologados por campo, versões e intervalos; pendências explícitas.
3. Proposta versionada antes/depois, aprovação humana autenticada e executor permitido pela política.
4. Confirmar leitura Bling por ID e espelho da mesma loja/ID com valores exatos.
5. Publicar somente após portão de canal e verificar URL real; divergência bloqueia.
6. Aplicar padrão progressivamente, sem sobrescrever dados válidos nem executar lote automático sem revisão individual.

## Estado da implementação
PR #542 é a implementação incremental; o modelo foi aprovado, mas esta norma documental não altera executores, banco, ERP ou site. CI aprovada não substitui teste real. O piloto CI001549 permanece em revisão de identidade/GTIN e períodos de aplicação; não publicar os candidatos como homologados. A liberação restrita de escrita exige concluir os portões e o teste de ponta a ponta. A política vigente de somente leitura da Mobis permanece válida enquanto não houver implantação homologada de nova política.
