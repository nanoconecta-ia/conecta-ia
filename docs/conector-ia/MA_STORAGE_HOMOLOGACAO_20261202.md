# Auditoria somente leitura — lojas-marca (02/12/2026)
Projeto Conecta.IA / Mobis. Nenhum objeto, bucket, grant ou policy alterado.

| Controle | Evidência |
|---|---|
| Bucket | lojas-marca, público |
| Limite | 524288 bytes (512 KiB) |
| MIME permitidos | image/png, image/webp, image/jpeg |
| Objetos visíveis na consulta administrativa | 0 |
| RLS storage.objects / storage.buckets | ativa em ambas |
| FORCE RLS | não |
| Grants de tabela storage.objects | SELECT/INSERT/UPDATE/DELETE para anon, authenticated e service_role |
| BYPASSRLS | anon/authenticated não; service_role sim |
| Policies em storage.objects | única policy observada: conecta_midia_preview_dono, SELECT authenticated, restrita a agente-anexos/mcp-midias e administração da loja |
| Policies storage.buckets | nenhuma observada |
| Policies próprias de lojas-marca | nenhuma observada |

Grants não equivalem a autorização de linha. O bucket público permite entrega do
objeto por URL pública; isso não libera upload/alteração/exclusão. RLS observada
não autoriza essas operações aos clientes comuns no bucket. Não foi realizado
teste de upload, alteração, exclusão ou acesso HTTP a objeto. O bucket está vazio
na consulta administrativa. Não concluir homologação de um fluxo de mídia.

Recomendação: não reutilizar até homologar direitos, escopo de loja e fluxo de
upload controlado, sem ampliar grants ou policies genéricas. Preservar fallback
por nome; nenhuma imagem nova será exibida sem fonte, direitos e aprovação.
Tabelas de referência: public.veiculo_midias e public.marca_identidade_publica.

## Preview PR #554
Criação autorizada até 2 horas a 0,01344/h, recusada pela API: branching disponível
apenas no plano Pro ou superior. Não criado; nenhum recurso temporário a excluir.
A branch default main é produção. Não aplicar nenhuma migração nela.
A sincronização do contrato v2 depende da validação do preview conforme decisão
do lojista. Nenhum link de ambiente físico isolado foi criado.
