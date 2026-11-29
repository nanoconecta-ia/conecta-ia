# Release pontual MOBIS — MA DISPLAY · INTERFACE HM candidata

Data: 29/11/2026

## Autorização do proprietário
"Divergências entre os mocks 'MA DISPLAY' que você enviou e o painel atual: obs em /sequência pode faz todos" (incorporação dos mocks oficiais engenharia MA DISPLAY em sequência — PR #519 merged).
"Sim e também do Conecta.IA" (liberação para publicar a tela nova e as correções do PR #518).

## Escopo autorizado
- Publicar o painel pós-merge dos PRs #518 e #519 (commit `4de30f3e`) no GitHub Pages
- Disponibilizar a tela **MOBIS M A DISPLAY · INTERFACE HM · CATÁLOGO INTELIGENTE** em `/ma-display` e `/loja/mobis/ma-display`
- Entregar 11 novos ícones candidatos do `ma-display-pilot` (5 categorias + 6 veículos) seguindo paleta oficial M-STYLE V3 (grafite `#1F2327`, vermelho `#E2181A`, aço `#A6A6A6`, branco `#FFFFFF`, gelo `#EAF2F6`)
- Barra de navegação com 8 abas (Início, Buscar Peça/SKU, Catálogo Técnico, Aplicação por Veículo, Categorias, Montadoras, Cruzamentos OEM/SKU, Rastreabilidade) e indicador visual "Conecta.IA online"
- Manter supressão de preço/estoque em modo catálogo informativo (PR #518) ativa no `loja-publica` v18

## Limites de governança
- **Nenhuma escrita** em Bling, estoque, preço, nota fiscal, OEM, GTIN, taxonomia ou cadastro de produto
- **Não substitui** a vitrine aprovada `LojaMobisNova` — a nova rota MA DISPLAY é adicional
- Ícones permanecem em estado `candidato` em `registro.json`; a promoção a `homologado` exige nova autorização pontual
- As 8 abas da nav bar são navegação visual apenas — não acionam consultas reais ao banco neste release
- Indicador "Conecta.IA online" é placeholder visual; não consulta endpoint de saúde real
- Rodapé da página MA DISPLAY declara explicitamente: "Prévia/mock com ícones candidatos (ilustrativos). Não é tela em produção, não publica, não altera banco/preço/taxonomia."
- `maIcones.ts` principal intocado — SVGs novos estão isolados em `painel/src/assets/ma-display-pilot/`
- Se o workflow `Painel (GitHub Pages)` falhar, não prosseguir para deploy
- `produto_automacao.pausado` continua travando qualquer escrita por agente

## Evidências
- PR #518 merged: https://github.com/nanoconecta-ia/conecta-ia/pull/518 (commit `e82fb419`)
- PR #519 merged: https://github.com/nanoconecta-ia/conecta-ia/pull/519 (commit `4de30f3e`)
- Build do painel: `tsc --noEmit` limpo, `npm run build` em 3.37s (1.27 MB JS, 488 KB CSS)
- CI do PR #519: 10/10 verdes (+ 1 skipped esperado em draft)

## Rollback
Se qualquer regressão for detectada após publicação, reverter adicionando commit em `main` que remova as rotas `/ma-display` e `/loja/mobis/ma-display` do `App.tsx`. Os SVGs e componente podem permanecer no repositório sem exposição pública (nenhuma referência externa a eles). Alternativamente, rebaixar à release anterior autorizada (`ac9f7e94` de 25/11/2026).
