# MA Display — biblioteca realista integral (inventário de produção)

29/11/2026. Escopo autorizado pelo lojista: completar os ativos visuais da biblioteca canônica e integrar à loja após homologação visual. Este documento é planejamento e registro de candidatos, não autorização de deploy nem homologação de mídia.

## Baseline

- 127 IDs canônicos em `painel/src/lib/maIcones.ts`; 11 variantes vinculadas na main antes deste lote.
- Lote inicial: reutilização de dois PNGs preexistentes, injeção e virabrequim, como candidatos. Total proposto: 13 vínculos; 114 restantes.
- Nenhum novo ID semântico criado; nenhuma alteração de logo, tipografia, taxonomia, ERP, preço, estoque ou aplicação.
- Van permanece uma classe distinta de furgão; sua inclusão semântica depende de revisão da taxonomia, não de associação por semelhança.

## Padrão e gates

- Referência: ativos MA Display do piloto de 28/11 e capturas de aprovação do lojista. Perspectiva 3D consistente, objeto reconhecível, aço/prata, grafite #1F2327, vermelho #E2181A, base grafite arredondada e campo externo branco. Sem textos, marcas inventadas ou alegações técnicas dentro da arte.
- Cada imagem deve representar o conceito do ID, não um SKU, OEM, composição ou compatibilidade comprovada. Preservar `Imagem ilustrativa — referência visual` e o fallback vetorial. Diferenciar componentes semelhantes (admissão/escape, motor completo/parcial/bloco) mediante revisão técnica; não inventar diferenças dimensionais universais.
- Usar mapa lateral `maIconesRealistas.ts`, com origem, licença, natureza e data reais. Não confundir ativo candidato com homologado. Licença de uso interno não equivale a autorização de publicação comercial. Aprovação explícita dos ativos e direitos antes da exposição pública.
- Produção em lotes; verificação de correspondência por ID, duplicidade visual, legibilidade, peso e carregamento, estado revogado e fallback. Integrar via `IconeMA` existente, mantendo vetor no painel compacto. Testar desktop e mobile 390 px, acessibilidade, navegação real e build antes de merge/deploy.
- Prioridade: sistemas restantes (escapamento, iluminação, velas e todas as peças); componentes motor; demais componentes; veículos e combustíveis; tipos, módulos e raízes. Manter PR visual independente do PR #530.

## Inventário de produção

Status **vinculado/candidato** não significa homologado; **a produzir** significa sem variante vinculada nesta revisão.

| ID canônico | Rótulo | Conceito | Estado |
|---|---|---|---|
| `sistema.motor` | Motor | Sistema motor | Vinculado/candidato |
| `sistema.suspensao` | Suspensão e direção | Sistema de suspensão | Vinculado/candidato |
| `sistema.freios` | Freios | Sistema de freio | Vinculado/candidato |
| `sistema.filtros` | Filtros | Filtragem | Vinculado/candidato |
| `sistema.eletrica` | Elétrica e ignição | Sistema elétrico | Vinculado/candidato |
| `sistema.arrefecimento` | Arrefecimento | Sistema de arrefecimento | Vinculado/candidato |
| `sistema.escapamento` | Escapamento | Sistema de escape | Vinculado/candidato |
| `sistema.transmissao` | Embreagem e transmissão | Transmissão | Vinculado/candidato |
| `sistema.iluminacao` | Iluminação | Iluminação | Vinculado/candidato |
| `sistema.lubrificantes` | Lubrificantes e fluidos | Fluidos | Vinculado/candidato |
| `sistema.carroceria` | Carroceria e acabamento | Carroceria | Vinculado/candidato |
| `sistema.acessorios` | Acessórios | Acessórios e ferramentas | Vinculado/candidato |
| `sistema.alimentacao` | Alimentação e injeção | Injeção | Vinculado/candidato |
| `sistema.vela` | Velas | Ignição por vela | Vinculado/candidato |
| `sistema.todas` | Todas as peças | Agrupador de categorias | Vinculado/candidato |
| `componente.cabecote` | Cabeçote | Componente do sistema motor | Vinculado/candidato |
| `componente.cabecote-parcial` | Cabeçote parcial | Cabeçote sem válvulas | Vinculado/candidato |
| `componente.comando` | Comando de válvulas | Eixo de comando com cames | Vinculado/candidato |
| `componente.valvula-admissao` | Válvula de admissão | Válvula de admissão (tulipa + haste) | Vinculado/candidato |
| `componente.valvula-escape` | Válvula de escape | Válvula de escape (tulipa + haste) | Vinculado/candidato |
| `componente.guia-valvula` | Guia de válvula | Guia tubular da haste da válvula | Vinculado/candidato |
| `componente.retentor-admissao` | Retentor de admissão | Vedação da haste de admissão | Vinculado/candidato |
| `componente.retentor-escape` | Retentor de escape | Vedação da haste de escape | Vinculado/candidato |
| `componente.coletor-admissao` | Coletor de admissão | Manifold de admissão | Vinculado/candidato |
| `componente.coletor-escape` | Coletor de escape | Manifold de escape convergente | Vinculado/candidato |
| `componente.motor-completo` | Motor completo | Conjunto motor (cabeçote + bloco) | Vinculado/candidato |
| `componente.motor-parcial` | Motor parcial | Short block + cabeçote (sem acessórios) | Vinculado/candidato |
| `componente.bloco-parcial` | Bloco parcial | Short block (sem cabeçote) | Vinculado/candidato |
| `componente.virabrequim` | Virabrequim | Munhões, moentes e contrapesos | Vinculado/candidato |
| `componente.biela` | Biela | Conecta pistão ao virabrequim | Vinculado/candidato |
| `componente.pistao` | Pistão | Pistão com anéis | Vinculado/candidato |
| `componente.bronzina` | Bronzina | Mancal de bronzina (meia-lua) | Vinculado/candidato |
| `componente.jet-cooler` | Jet cooler | Bico de resfriamento da saia do pistão | Vinculado/candidato |
| `componente.junta-cabecote` | Junta de cabeçote | Vedação entre bloco e cabeçote | Vinculado/candidato |
| `componente.parafuso-cabecote` | Parafuso de cabeçote | Parafuso estojo do cabeçote | Vinculado/candidato |
| `componente.amortecedor` | Amortecedor | Cilindro hidráulico com haste | Vinculado/candidato |
| `componente.mola-suspensao` | Mola helicoidal | Mola de compressão da suspensão | Vinculado/candidato |
| `componente.bandeja-suspensao` | Bandeja de suspensão | Braço inferior/superior | Vinculado/candidato |
| `componente.pivo-suspensao` | Pivô de suspensão | Articulação esférica da bandeja | Vinculado/candidato |
| `componente.terminal-direcao` | Terminal de direção | Rótula de direção | Vinculado/candidato |
| `componente.bieleta-estabilizadora` | Bieleta da estabilizadora | Barra curta com duas rótulas | Vinculado/candidato |
| `componente.barra-estabilizadora` | Barra estabilizadora | Barra em U transversal | Vinculado/candidato |
| `componente.coxim` | Coxim | Bloco de borracha com fixação | Vinculado/candidato |
| `componente.rolamento-cubo` | Rolamento de cubo | Rolamento de roda | Vinculado/candidato |
| `componente.alternador` | Alternador | Gerador de carga do motor | Vinculado/candidato |
| `componente.motor-arranque` | Motor de arranque | Partida (solenoide + motor) | Vinculado/candidato |
| `componente.bateria` | Bateria | Bateria 12V | Vinculado/candidato |
| `componente.sensor` | Sensor | Sensor automotivo genérico | Vinculado/candidato |
| `componente.chicote` | Chicote elétrico | Conjunto de fios | Vinculado/candidato |
| `componente.bobina-ignicao` | Bobina de ignição | Bobina individual ou dupla | Vinculado/candidato |
| `componente.kit-embreagem` | Kit de embreagem | Disco + platô + rolamento | Vinculado/candidato |
| `componente.disco-embreagem` | Disco de embreagem | Disco com cubo estriado | Vinculado/candidato |
| `componente.plato-embreagem` | Platô de embreagem | Platô com molas membrana | Vinculado/candidato |
| `componente.rolamento-embreagem` | Rolamento de embreagem | Atuador do platô | Vinculado/candidato |
| `componente.volante-motor` | Volante do motor | Volante de inércia | Vinculado/candidato |
| `componente.homocinetica` | Junta homocinética | Tulipa estriada do semi-eixo | Vinculado/candidato |
| `componente.semi-eixo` | Semi-eixo | Eixo com juntas nas pontas | Vinculado/candidato |
| `componente.cilindro-mestre` | Cilindro mestre | Cilindro mestre de freio ou embreagem | Vinculado/candidato |
| `componente.cilindro-auxiliar` | Cilindro auxiliar | Cilindro escravo (atuador) | Vinculado/candidato |
| `componente.pastilha-freio` | Pastilha de freio | Par de pastilhas com suporte metálico | Vinculado/candidato |
| `componente.disco-freio` | Disco de freio | Disco ventilado | Vinculado/candidato |
| `componente.pinca-freio` | Pinça de freio | Pinça (cálipeche) abraçando o disco | Vinculado/candidato |
| `componente.tambor-freio` | Tambor de freio | Tambor traseiro | Vinculado/candidato |
| `componente.flexivel-freio` | Flexível de freio | Mangueira de freio com terminais | Vinculado/candidato |
| `componente.radiador-core` | Radiador | Colmeia com reservatório | Vinculado/candidato |
| `componente.bomba-dagua` | Bomba d'água | Bomba acionada por correia | Vinculado/candidato |
| `componente.valvula-termostatica` | Válvula termostática | Cápsula de cera expansiva | Vinculado/candidato |
| `componente.ventoinha` | Ventoinha | Eletroventilador | Vinculado/candidato |
| `componente.mangueira-arrefec` | Mangueira | Mangueira de arrefecimento | Vinculado/candidato |
| `componente.bico-injetor` | Bico injetor | Injetor eletrônico com leque | Vinculado/candidato |
| `componente.bomba-combustivel` | Bomba de combustível | Bomba elétrica dentro do tanque | Vinculado/candidato |
| `componente.corpo-borboleta` | Corpo de borboleta | TBI com válvula borboleta | Vinculado/candidato |
| `veiculo.passeio` | Passeio | Automóvel de passeio | A produzir |
| `veiculo.suv` | Utilitário / SUV | Utilitário esportivo | A produzir |
| `veiculo.furgao` | Furgão | Furgão fechado (Van é classe distinta, não misturar — norma 28/11) | A produzir |
| `veiculo.picape` | Picape | Picape | A produzir |
| `veiculo.caminhao` | Caminhão leve | Caminhão / chassi-cabine | A produzir |
| `veiculo.moto` | Moto | Motocicleta | A produzir |
| `combustivel.diesel` | Diesel | Combustível diesel | A produzir |
| `combustivel.gasolina` | Gasolina | Combustível gasolina | A produzir |
| `combustivel.etanol` | Etanol | Combustível etanol | A produzir |
| `combustivel.flex` | Flex | Bicombustível flex | A produzir |
| `combustivel.eletrico` | Elétrico | Propulsão elétrica a bateria | A produzir |
| `combustivel.hibrido` | Híbrido | Propulsão híbrida (subtipo exige documento) | A produzir |
| `tipo.montadora` | Montadora | Fabricante do veículo | A produzir |
| `tipo.modelo` | Modelo | Modelo de veículo | A produzir |
| `tipo.geracao` | Geração | Geração / fase do modelo | A produzir |
| `tipo.carroceria` | Carroceria | Carroceria / baú (não identifica motor) | A produzir |
| `tipo.motor` | Motor | Código de motor | A produzir |
| `tipo.tracao` | Tração | Configuração de tração (4x2 ≠ eixo motriz implícito) | A produzir |
| `tipo.combustivel` | Combustível | Combustível declarado | A produzir |
| `tipo.propulsao` | Propulsão | Propulsão (elétrica, híbrida, combustão) | A produzir |
| `tipo.sistema` | Sistema | Sistema do veículo | A produzir |
| `tipo.componente` | Componente | Componente técnico | A produzir |
| `tipo.categoria` | Categoria | Categoria da taxonomia | A produzir |
| `tipo.ano` | Ano | Ano / período de aplicação | A produzir |
| `tipo.mercado` | Mercado | Mercado (BR e outros) | A produzir |
| `tipo.oem` | OEM | Código original por aplicação | A produzir |
| `tipo.sku` | SKU | Identidade física do ERP | A produzir |
| `tipo.aplicacao` | Aplicação | Aplicação homologada peça × veículo | A produzir |
| `tipo.epc` | EPC | Catálogo eletrônico por figura | A produzir |
| `modulo.inicio` | Início | Painel inicial | A produzir |
| `modulo.nano` | Nano.IA | Estúdio e agente | A produzir |
| `modulo.robo` | Assistente | Agente operacional | A produzir |
| `modulo.olho` | Observação | Visão do agente | A produzir |
| `modulo.catalogo` | Catálogo | Catálogo inteligente | A produzir |
| `modulo.matriz` | Matriz | Matriz e taxonomia | A produzir |
| `modulo.taxonomia` | Taxonomia | Árvore de categorias | A produzir |
| `modulo.revisao` | Revisão | Fila de revisão humana | A produzir |
| `modulo.historico` | Histórico | Registro auditável | A produzir |
| `modulo.ajustes` | Ajustes | Preferências | A produzir |
| `modulo.grafico` | Indicadores | Dashboards medidos | A produzir |
| `modulo.imagens` | Imagens | Mídia e SEO | A produzir |
| `modulo.web` | Web | Pesquisa autorizada | A produzir |
| `modulo.contexto` | Espelho do ERP | Espelho somente leitura | A produzir |
| `raiz.erp` | Identidade ERP | Cadastro físico de origem (Bling) | A produzir |
| `raiz.lifecycle` | Nano Lifecycle | Eventos, versões e tarefas | A produzir |
| `raiz.engineering` | Nano Engineering | Relações técnicas com evidência | A produzir |
| `raiz.taxonomy` | Nano Taxonomy | Nós, arestas e versões | A produzir |
| `raiz.visual` | Nano Visual Studio | Mídia, licença e vínculo | A produzir |
| `raiz.commercial` | Nano Commercial | Consulta, cotação e minuta | A produzir |
| `raiz.supplier` | Nano Supplier | Ofertas de fornecedor autorizadas | A produzir |
| `raiz.radar` | Nano Radar | Observação de mudanças | A produzir |
| `raiz.seo` | Nano SEO | Página de aplicação indexável | A produzir |
| `raiz.vitrine` | Vitrine Mobis | Projeção pública SKU × aplicação | A produzir |
| `raiz.analytics` | Nano Analytics | Métrica com fonte e janela | A produzir |
| `raiz.auditor` | Nano Auditor | Verificação independente de gates | A produzir |

## Lote 01 — quatro imagens novas preparadas

O pacote `MA-Display-lote-01.zip` contém os quatro recortes PNG (627 × 627), as versões WebP (256 × 256) e manifesto. O manifesto de integração versionado é `docs/conector-ia/ma-display-lote-01-manifesto.json`. Os bytes de imagem ainda não foram enviados ao GitHub nesta revisão; os quatro IDs continuam **a integrar**, sem contabilizá-los como vinculados.

No checkout isolado da branch deste PR, extraia o pacote e execute:

```sh
node scripts/importar-ma-display-lote-01.mjs /caminho/da/pasta-extraida
```

O script valida SHA-256, tamanho, ID canônico e colisões antes de escrever os ativos e o mapa. Não faz commit, push nem deploy. Revise o diff e o build; mantenha o PR em rascunho até a homologação visual e autorização de uso público. O novo conjunto elevará a cobertura de 13 para 17 vínculos, completando os 15 sistemas, se a importação for concluída. A biblioteca em produção permanece inalterada.

## Integração dos sistemas e motor — atualização

Os 22 binários WebP foram conferidos contra o manifesto SHA-256 e vinculados nesta revisão da branch do PR #531. Cobertura proposta: 35/127 IDs (15/15 sistemas, 20/20 componentes de motor). Os 92 demais IDs ainda não possuem variante vinculada. A nota anterior sobre os arquivos fora do GitHub descreve o estado histórico anterior a este commit. A autorização do lojista para prosseguir e publicar foi recebida; os ativos continuam candidatos até validação técnica, visual, de direitos e dos fluxos de publicação. Não afirmar publicação com base neste commit.

## Lote 03 — suspensão, direção, elétrica e alimentação

18 WebP novos de 256 × 256, 157.108 bytes, SHA-256 conferidos antes da transferência. Cobertura cumulativa proposta: 53/127 (41,7%); 74 pendentes. Todos ilustrativos/candidatos, sem validação de aplicação por imagem. A branch deste lote parte do PR #531 e não altera seus gates. Não implica publicação.

## Lote 04 — transmissão, freios e arrefecimento

19 novos WebP de 256 × 256, 231782 bytes, com manifesto SHA-256 e teste de integridade ampliado. Cobertura cumulativa proposta: 72/127 (56,7%): 15 sistemas e 57 componentes técnicos vinculados; 55 demais IDs pendentes. Imagens ilustrativas, candidatas, sem comprovação OEM ou aplicação. PR incremental dependente do lote 03; não implica publicação.
