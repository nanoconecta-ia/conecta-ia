# META — revisão de continuidade da Fase 1
Base Claude: f8995168f892bbc7cb68f2b9dec649c184947e80. Branch isolada, PR dependente da #579; não mergear nem aplicar em produção.

## Correções nesta etapa
- Tabelas novas: RLS sem políticas diretas e revogação explícita de acesso anon/authenticated/PUBLIC. A futura projeção pública deve usar contrato allowlist, sem expor as tabelas internas.
- FKs compostas produto_id + loja_id nos vínculos novos.
- Publicações: modo informativo por padrão, noindex por padrão, uma ficha mestre e N páginas editoriais por aplicação, sem duplicar ERP. Não substitui a RPC comercial.
- EPC: PNC contextual, coordenadas pareadas; não inferir OEM nem divulgar pranchas não autorizadas.
- Teste SQL integrado à descoberta de supabase/tests/rodar_tudo.sh; rejeições capturam somente a classe esperada, não qualquer erro.

## Portões que continuam pendentes
- Conferir a sobreposição de produto_industrial/produto_loja_industrial com pecas_ref/produto_pecas_ref; não migrar dados nem criar identidade paralela sem plano.
- Reconciliar publicacoes com produto_aplicacoes (já possui páginas editoriais), com catalogo_informativo_definir e publicar_produto. Uma autoridade de publicação. Validar aplicação aprovada ligada à MESMA peça e loja, imagem aprovada do mesmo produto e ausência de duplicados. A tabela nova é candidata, não está ligada a rotas nem APIs.
- Conferir permissões específicas do backend e RLS em preview. Nenhuma permissão nova de agente; não usar service_role como atalho para o Porteiro.
- Reconciliar contagem: 12 REUSAR, 6 ESTENDER, 4 LACUNA na lista linha a linha; se categoria passar para ESTENDER, 11/7/4. Não contar categoria duas vezes.
- Confirmar FKs, tipo de GTIN, checksum, aliases multivalorados, normalização de MPN, revisão e licença por prancha/nó, polígonos válidos e escopo de evidência.
- A regra mestre vigente admite ficha informativa sem foto e preço, e mantém venda, offers, price, disponibilidade e Merchant feed desligados até autorização expressa. Pausa da automação não revoga ficha já autorizada. Aplicações pendentes não geram páginas públicas.
- Próxima etapa após testes: reutilizar espelhamento e grafo, integrar projeção e taxonomia, depois MA Display R03/R05 e SEO em Next.js. Respeitar N páginas editoriais por SKU, sem páginas duplicadas apenas por paleta.

## Validação
Executar supabase/tests/rodar_tudo.sh em Postgres descartável. O teste novo é supabase/tests/meta_fase1_seguranca.sql. Testes de FK com dados de duas lojas, transições da publicação, rollback real e API pública continuam obrigatórios. Não declarar homologação com base apenas em compilação ou estrutura. Nenhuma alteração ERP, banco hospedado, merge ou deploy autorizados nesta etapa.
