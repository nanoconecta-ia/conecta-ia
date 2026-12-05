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


## Continuidade Fase 2 — 2026-12-05
- HEAD anterior ab9dd9b: seis workflows concluídos com sucesso; logs dos jobs banco (145830608585) e conector (145830608797) confirmam execução de meta_fase1_seguranca.sql (10 verificações), 60 e 56 suítes SQL respectivamente. Não somar suítes repetidas como testes independentes. Suite TS do conector: 1353 testes, 1350 passaram, 3 não passaram por skip/todo a confirmar, zero falhas.
- A RPC candidata conciliar_identidade_espelho da #579 não comprova identidade/consentimento, usa SKU não exclusivo e pode despausar. Revogado EXECUTE de PUBLIC, anon, authenticated e service_role até reconstrução sob portão humano. A FK de auditoria foi composta por loja e produto, com delete restrict. Mocks anteriores não comprovam a operação autorizada. Não expor esta RPC ao MCP.
- Adicionado meta_diagnostico_espelho(loja UUID, produto UUID), invoker, leitura apenas pelo backend. Usa produtos, produto_automacao, produto_pecas_ref e pecas_ref; não escolhe mestre, não cria identidade, não retorna preço/saldo e nunca concede escrita. Verifica histórico por SKU exato normalizado apenas por trim/case; não é auditoria do ERP remoto/GTIN/NF nem substitui os portões existentes.
- A identidade técnica canônica para este diagnóstico continua pecas_ref e o vínculo direto aprovado produto_pecas_ref. Não preencher produto_industrial/produto_loja_industrial até reconciliar a duplicidade de modelagem. O diagnóstico não é exposto em API nem front-end.
- Teste meta_fase2_espelho.sql usa duas lojas e registros sintéticos, bloqueio de excluído/pausado, privilégios e preservação de preço/saldo. Validar no HEAD final, não no CI anterior.
- A próxima integração deverá confrontar a #577 (sync protegido) e #555 (concessão) antes de alterar o sincronizador, e preservar as decisões existentes. Nenhum merge/deploy.


## Continuidade Fase 3 — taxonomia universal
- CI do HEAD de43752 acusou erro de sintaxe na migration 20261205100003, delimitador do corpo PL/pgSQL reduzido a um cifrão. Corrigido em 0caece8 com tag nomeada. Revalidar banco e testes das fases 1–3 no HEAD atual.
- A função privada meta_matriz_aplicacoes(loja UUID, produto UUID) reutiliza produtos, produto_pecas_ref, pecas_ref, pecas_aplicacoes_tecnicas, versoes, geracoes, modelos, montadoras, motores e versao_motor; não cria árvore paralela. Apenas peça e vínculo direto aprovados. Separa versão BR, versão internacional e revisão; conflitos entre mercados, aplicação sem versão, status pendente e motor sem vínculo aprovado entram em revisão. Período de catálogo não é fim de produção. Sem propagação por ref_cruzada. A função não autoriza escrita/publicação e não está integrada à API pública.
- A fixture camada_conhecimento.sql testa regionalização, ausência de transitividade, conflito de mercado, candidato, ano final ausente, isolamento por UUID e privilégios. Continua pendente validar motor e janelas com fixtures específicas, regras de categoria e documentos/fonte, taxonomia de veículos fora das categorias atuais do schema e integração com facetas #554. Não declarar a taxonomia universal completa.
- Sem merge, deploy, alteração de ERP ou banco hospedado.


## Continuidade Fase 4 — intercâmbio multimarcas
- CI do HEAD 7ee81be: 6/6 workflows concluídos com sucesso; job banco 145834754692 confirmou 61 suítes SQL, camada_conhecimento 28 verificações, meta_fase1_seguranca 10 e meta_fase2_espelho 5. Isso comprova a execução das suítes anteriores, não homologação de produção.
- meta_matriz_intercambio(loja UUID, produto UUID) reutiliza o vínculo direto aprovado produto_pecas_ref + pecas_ref, ref_cruzada, fabricantes_peca, montadoras, fontes, evidencias e peca_especificacoes. Não busca por código solto nem cria outro grafo.
- Separa referência cruzada documentada, relação técnica registrada (equivalência/substituição conforme tipo original) e revisão. Status aprovado é registro existente, não uma nova homologação. Destino não aprovado ou evidência técnica vazia impede a classificação como relação técnica registrada.
- Preserva origem/destino e sentido relativo à peça âncora, mercado, período de catálogo, fonte e confiança registrada. Não inverte sucessão nem realiza fecho transitivo; nunca transfere aplicações. A lista de medidas é independente por peça, não conclui equivalência por tamanho parecido.
- Evidências individuais mostram metadados privados e contagem de fontes distintas confirmadas, sem tratar contagem como prova de independência editorial. A futura pesquisa deve usar a estrutura existente busca_segura/evidencia.ts e intercambio.ts, além de triangulação entre EPC, fabricante e B2B, respeitando fonte original, contexto brasileiro e direitos de acesso. Não incorporar os códigos OC1224 como homologados nem cadastrar dados reais neste commit.
- Testes em camada_conhecimento.sql: código coincidente de outro fabricante, aresta indireta, direção de sucessão, candidato, duplicação de fonte, medidas independentes, isolamento de loja e bloqueio de acesso direto. Validar no HEAD final.
- Pendente: integração com executor de pesquisa, provas de independência de fontes, atributos categoria-específicos (rosca, válvula bypass, vedação, tolerância etc.), autorização por tarefa, portão de aprovação e API pública. Não declarar fase 4 integralmente homologada.
- Nenhum merge, deploy, escrita no Bling ou banco hospedado.


## Continuidade Fase 5 — EPC e PNC
- HEAD 8138008: cinco workflows concluídos com sucesso, chat operacional cancelado (não contar como aprovado). Job banco 145840312701: 61 suítes SQL, camada_conhecimento 38 verificações, segurança 10, espelho 5.
- Estendidas pranchas_epc e nos_pnc (migrations ainda em Draft). Prancha identifica fonte, catálogo, código, versão, mercado e revisão; licença registrada requer fonte, data de revisão, SHA-256 e dimensões. PNC contextualizado por prancha, aplicação e referência genuína OEM; não é chave universal.
- Geometria normalizada com par x/y, polígono numérico limitado a 3–64 vértices distintos, coordenadas 0–1 e área não nula. Validação de auto-interseções de todos os polígonos ainda pendente.
- meta_matriz_epc(loja UUID, produto UUID) é invoker, restrita ao backend; reutiliza matriz de aplicações, valida versão, montadora do OEM e evidência do próprio nó; sem licença registrada ou vínculo documentado omite geometria. Nunca retorna URL original, arquivo, markup ou autorização de mídia/publicação. Licença registrada é metadado, não prova jurídica independente. A associação precisa de verificação humana e fonte real.
- epc_overlay.ts converte coordenadas normalizadas em dados para viewBox/círculo/polígono, sem interpretar HTML externo. O componente visual futuro deverá renderizar apenas esses dados e textos escapados, usando mídia autorizada e hash conferido. Testes de escala e entradas inválidas; ainda não é viewer integrado.
- Testes SQL com diagramas e códigos fictícios: PNC contextual, licença ausente, evidência trocada, isolamento de loja, geometria inválida e privilégios. Sem coletar pranchas reais PartSouq nem importar material de terceiros. Pendente: coletor autorizado, revisão de licença, armazenamento, associação OEM comprovada por fonte e aplicação, gate de mídia, auditoria de revisões, integração do visualizador e testes browser responsivos.
- Sem merge/deploy/escrita no Bling ou Supabase hospedado. Validar CI do HEAD final.


## Continuidade Fase 6 — Porteiro e MCP
- HEAD c0f05ea: falha de sintaxe na migration EPC, causada por substituição textual do delimitador de regex SHA-256 que duplicou parte do arquivo. Reparada em d40bb5e; exige novo CI.
- meta_contexto_reserva reusa mcp_reservar_tarefa_individual com tentativa explícita (1–3), sem renovar lease nem criar reserva. Revalida dono autenticado, consentimento, loja, tarefa, produto, SKU, identidade, pausa e travas do Porteiro. Bloqueia histórico ambíguo de SKU; não substitui confirmação Bling/NF.
- Nova ferramenta conecta.enriquecimento.contexto_tecnico no registro existente, escopo propor, somente MCP, sem chat. Handler deriva dono da credencial autenticada, nunca dos argumentos. Retorno limitado a indicadores e contagens; sem documentos, URL, custo, estoque ou escrita. Não substitui a pesquisa nem concede aprovação.
- Testes no script de reserva existente: tentativa/credencial incorreta, produto/loja/SKU divergente, pausa, expiração e prazo/tentativa preservados. Validação depende do novo CI. A ferramenta não foi descoberta pelo cliente externo nem testada em sessão OAuth real. Nenhuma alteração no contrato das ferramentas anteriores, nenhuma execução de fila de produção.
- Pendente: homologar preflight do tools/list na conexão efetiva, renovar OAuth de verdade, revisar PRs 555 e 578, conferir proposta persistida e revogação, integração do painel e pesquisa real com fontes. Sem merge/deploy.


## Continuidade Fase 7 — MA Display, primeira integração
- HEAD a9ee981: job banco 145842724808 aprovado (61 suítes SQL, camada_conhecimento 50 verificações, contexto MCP conserva prazo/tentativa e recusa acessos). Job funções falhou no teste de patrimônio MCP-98-01; preparação falhou por artefato autocontido desatualizado. Não enfraquecer baseline, nem ignorar teste. Registro/handler da ferramenta nova revertidos até regeneração e validação de contrato, artefatos e preflight; meta_contexto_reserva permanece privada e testada no banco descartável. A Fase 6 não está homologada.
- Referências R03/R05 originais conferidas. Integrado FichaEngenhariaMobis na ficha completa e na ficha retrátil existente, sem mudar modelos da vitrine, cabeçalho, cascata, rota ou logos. Seções de identidade, especificações, aplicações, OEM, intercâmbio e EPC/documentação. Reutiliza exclusivamente contrato público existente, não chama RPCs privadas. Prévia suprime referências/aplicações/especificações; período sem fim não vira compatibilidade ilimitada. Mantém piloto CI003696 e galeria sem corte, área 3:4.
- Loja-publica: referências/fotos vinculadas ao UUID da linha elegível, sem buscar registros históricos pelo SKU; prévia não recebe referências aprovadas de outros registros. O retorno montarVitrine continua em allowlist; não acrescenta UUID interno à resposta. Testar API negativa com produto histórico e duplicidade antes de produção.
- SSR Next: ficha com navegação semântica, galeria autorizada, distinção MPN/OEM/referências, sem estoque comercial, EPC sem imagem. Filtro de produto ativo; suprime preço/saldo/identidade ERP no objeto retornado. Consulta de imagens permanece no cliente anon com RLS de direitos existente, não concede acesso à view privada nem usa service_role. Requer auditoria de grants/colunas na Fase 9, teste real SSR e integração da API pública. Não afirmar que projeção pública completa está pronta.
- Testes do helper R05 incluídos no painel. Ainda não há visualizador EPC ligado a dados/mídia real, filtro por mercado documentado no contrato público, intercâmbio estruturado por fabricante, documentos autorizados, perfil de cores dinâmico ou teste visual desktop/mobile desta revisão. Não publicar OC1224 nem importar imagem original. 
- Sem merge, deploy, alteração de ERP ou Supabase hospedado. Validar workflows do HEAD final e capturas reais antes de homologar.


## Continuidade Fase 8 — identidade visual contextual
- HEAD a2813ee: 10 de 12 workflows aprovados, 1 cancelado (chat operacional), 1 falhou (interface, job 145844952087: seletor .ma-ficha-retratil h3 encontrou dois títulos). Corrigida a hierarquia semântica do novo componente: h4/h5 na ficha retrátil e h2/h3 na ficha completa; teste original mantido. Web Next, painel, preparação sem deploy, OAuth e banco passaram nesse HEAD. Workflow de publicação protegida em PR executa validação, não deploy.
- R05 conferido no HTML original: MAHLE #164d80/#112e4e/#eaf1f8; Hyundai #002c5f/#071c38/#e9eff8; Kia #344951/#111d24/#e9eef0; Mitsubishi #b82032/#741421/#faeaec. São referências de design, não aprovação de vínculo de veículo nem de marca. Nenhuma paleta real inserida ou aprovada.
- Reutilizada perfis_visuais da Fase 1, adicionando escopo loja_id, unicidade por loja/identidade e requisitos de aprovação. RPC meta_perfis_ficha restrita ao backend service_role, verifica produto publicado ativo, loja ativa, vínculo industrial direto aprovado, aplicação BR e correspondência a modelo da aplicação pública aprovada. Perfil deve ter aprovação por lojista vigente. Retorna somente tipo, nome canônico e três tokens de cor. Não retorna logo, aprovador, UUID, nem CSS bruto.
- loja-publica só chama RPC na ficha Mobis do UUID elegível exato; erro, prévia ou resultado ambíguo não exibe perfil. Validadores TypeScript no servidor e painel aceitam apenas hex de seis dígitos e contraste mínimo 4,5:1 nas combinações usadas (texto branco/accent, branco/deep e grafite/soft).
- FichaEngenhariaMobis aplica tokens exclusivamente ao bloco técnico, tanto na ficha retrátil quanto completa. Seletor de montadora muda aparência, não fabricante, identidade, dados, canonical ou URL. Fallback institucional grafite, vermelho e gelo. Cabeçalho e logo preservados. Paleta publicada existente da loja não foi substituída. Testes de paletas R05, contraste, ausência de perfil, metadados, seleção, isolamento e revogação incorporados.
- Pendente: execução dos novos testes no HEAD final, evidência visual em desktop/mobile, fluxo autenticado de criação e aprovação de perfis por lojista, registro de revisão/histórico imutável, logos licenciados e integração SSR por projeção segura (sem service_role no navegador). Não existe cadastro de perfil real aprovado nesta etapa, portanto fallback é comportamento esperado. Tipografia MA licenciada continua pendente. A integração da ferramenta MCP externa ainda não foi reativada.
- Sem merge, deploy, acesso de escrita ao Bling ou alteração de banco hospedado.


## Continuidade Fase 9 — minimização e privacidade (parcial)
- HEAD f604457: banco falhou na primeira asserção de perfis (camada_conhecimento.sql:209). Fixture de produto CK não explicitava situação A; ajustada a fixture e loja ativa sem alterar o gate. Revalidar no novo HEAD. Não declarar causa comprovada até teste passar.
- Auditoria estática: a migration original 20261013000003 concede SELECT de tabela inteira de produtos a anon; 20261014000002 concede o mesmo para códigos/aplicações. A UI não é fronteira de segurança. A proposta de restringir grants por coluna e RLS foi bloqueada pela ferramenta antes de registro; nenhuma alteração de ACL foi aplicada por esta etapa. P0 impeditivo de publicação: revisão humana da matriz de permissões, testes REST/anon/authenticated em banco descartável, escopo por tenant e verificação dos RPCs/views existentes. Não contornar o bloqueio. Identificadores de rota/junção ainda são usados pelo SSR; não confundir UUID público de rota com ID ERP.
- SSR vitrine.ts: seleção explícita sem bling_id, preço, estoque, fontes brutas e confiança interna; projeções explícitas em vez de espalhar objetos do banco; compatibilidade com tipos existentes via valores vazios/nulos. Aplicação filha e irmãs exigem flag de consulta legada além de aprovação, não substitui prova SEO. Continua usando anon/RLS. Não equivale a restringir REST direto.
- loja-publica: Mobis fica em catálogo informativo independentemente da configuração genérica de venda; não seleciona preço/saldo na consulta de produtos quando suprimidos, banners preservam preço nulo. Outros lojistas mantêm política anterior. Testes da regra adicionados. Não autorizar venda nem Merchant Center.
- Pendente: aprovação/remoção de dados pessoais em texto livre (nome, descrição, aplicação, mídia e políticas), revisão da exposição de URLs e cache, testes reais de segurança, inventário de RPCs públicas, reconciliação de publicacoes com portão existente, projeção de matrizes técnicas e direitos de EPC. A projeção pública não está homologada; sem alegação de conformidade LGPD integral.
- Sem merge, deploy ou alteração no Bling/Supabase hospedado.
