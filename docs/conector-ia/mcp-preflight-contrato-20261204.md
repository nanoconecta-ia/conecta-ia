# Homologação mínima MCP e prevenção de contrato desatualizado — 04/12/2026

Referência: [Regra Mestra #572](https://github.com/nanoconecta-ia/conecta-ia/issues/572). Escopo MOBIS: identificar, reservar, propor, conferir persistência e submeter à aprovação humana. Nenhuma evolução de layout, recurso pago ou publicação automática.

## Evidência do incidente

- SKU 82892 excluído; 82892/ ativo, candidato a mestre (Bling 16622651039), com GTIN cadastrado 7891252828923 e marca divergente do histórico SABO. A conciliação física/documental continua pendente. A tarefa 7b72af55-c076-4c59-91f0-bde7266d4d6b pertence ao produto f51e5e2f-7c97-4e73-a31b-f78f2f848ed5; elegibilidade preliminar não é autorização.
- Cliente rejeitou os argumentos de reserva antes de chamar o servidor: Additional properties are not allowed (produto_id, sku, tarefa_id). Contrato recebido: objeto sem propriedades.
- [Deploy MCP](https://github.com/nanoconecta-ia/conecta-ia/actions/runs/47379465448) bem-sucedido no commit 22e19df4556ff99308a55075dc8f2438335d2312. Inspeção direta no Supabase confirmou conector-mcp v17 ativo com os três campos obrigatórios no registro e tools/list projetando f.entrada. O cliente expõe descrição antiga e também não expõe tarefa_id/tentativa em propostas. Causa exata da divergência de descoberta (snapshot, sessão, configuração do app ou rota) ainda não isolada por tools/list autenticado no mesmo cliente.
- Catálogo: 7 publicados, 1 publicado com estoque nos filtros; consulta não possui filtro exclusivo de publicados nem paginação. Deficiência separada, não ampliar escopo do piloto.
- SKU 82892/ apresentou divergência entre ficha (peso ausente) e publicacao.preparar (pronto); bula incompleta, aplicações e OEM não homologados. Testes negativos de URL de imagem recusaram endereço inválido, não comprovam upload. Não inserir foto em produto de identidade incerta.

## Preflight obrigatório, sem escrita

1. Recuperar regras vigentes; autenticar via fluxo existente. Consultar a lista real tools/list da conexão do cliente autorizado, reunir todas as páginas, sem tokens no chat ou no repositório.
2. Executar `node scripts/mcp-preflight-contrato.mjs caminho-do-snapshot.json` (ou stdin). `--self-test` executa fixtures locais. Verificador não acessa rede nem dados de produtos; compatibilidade não concede autorização. Usar a lista da mesma conexão que executará a missão, não uma lista apenas do servidor.
3. Se contrato divergente ou ferramenta ausente, parar antes de reservar/propor. Ausência pode ser escopo; não ampliar privilégios nem chamar reserva sem argumentos. Registrar evidência, revisar endpoint e descoberta, não redeploy sem divergência do servidor comprovada.
4. Atualização da descoberta depende do cliente. Em workspace com controle de ferramentas, administrador autorizado usa Configurações do workspace / Plugins / Gerenciar apps legados / Controle de ferramentas / Atualizar, revisa mudanças e publica se aplicável. Em app de desenvolvimento procurar atualização da conexão nas configurações disponíveis; se não houver, solicitar ao responsável pelo plugin atualização da definição. Não desinstalar nem revogar credenciais automaticamente. Voltar ao chat e invocar o plugin novamente. Documentação: https://help.openai.com/pt-br/articles/12584461-connecting-custom-mcp-servers-in-chatgpt .
5. Comparar os contratos de reserva, propostas e conclusão; executar apenas com consentimento registrado, identidade reconciliada e autorização vigente. Se falhar, informar motivo e parar; não repetir a mesma chamada em loop.

## Aceitação do piloto

- Confirmar marca e código de fábrica por documento e produto físico; resolver candidato a mestre sem fundir histórico ou alterar ERP pelo MCP.
- Reservar tarefa exata com tarefa_id, produto_id, SKU e guardar tentativa retornada. Respeitar pausa, escopo, exclusividade, expiração e vínculo da credencial.
- Propor campos técnicos com fonte, unidade e confiança; não inventar OEM, aplicação ou dimensão. Foto real com fonte/direitos, fundo branco quando disponível; registrar foto_pendente se não houver. Conferir produto_id e leitura da persistência, sem aprovar/publicar.
- Confirmar propostas persistidas e concluir reserva segundo contrato. Aprovação e execução cadastral são atos humanos previstos no Porteiro. Separar proposta preparada, gravada, aprovada e cadastro efetivo.
- Homologação somente com evidências reais de sucesso e bloqueios negativos. Nenhuma gravação de produto foi comprovada neste incidente.

Este procedimento e o verificador estão sujeitos à revisão do PR; não alegam integração automática ao ChatGPT nem implantação em produção.
