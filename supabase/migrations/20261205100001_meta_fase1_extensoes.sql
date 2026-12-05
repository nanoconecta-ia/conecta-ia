-- =============================================================================
-- META Fase 1 — Extensões a tabelas existentes para Nano EPC Brasil
-- Branch: claude/intelligent-babbage-sk515d
-- Reversível: ver DOWN ao final
-- =============================================================================

-- 1) fabricantes_peca: alias normalizado, ativos visuais, licença
alter table public.fabricantes_peca
  add column if not exists alias_normalizado text,
  add column if not exists ativos_visuais jsonb,
  add column if not exists licenca_uso text;

create index if not exists fabricantes_peca_alias_idx
  on public.fabricantes_peca (alias_normalizado)
  where alias_normalizado is not null;

comment on column public.fabricantes_peca.alias_normalizado
  is 'Nome normalizado para busca (lowercase, sem acentos, sem pontuação). Ex: trim-go → trimgo';
comment on column public.fabricantes_peca.ativos_visuais
  is 'JSON: {logo_url, logo_svg, cor_primaria, cor_secundaria}. Ativos licenciados da marca.';
comment on column public.fabricantes_peca.licenca_uso
  is 'Tipo de licença para exibir logo/marca: proprietaria, autorizada, referencial, pendente';

-- 2) fontes: hash, trecho, confiança estimada, campo suportado
alter table public.fontes
  add column if not exists hash_conteudo text,
  add column if not exists trecho_permitido text,
  add column if not exists confianca_estimada numeric(3,2)
    check (confianca_estimada between 0 and 1),
  add column if not exists campo_suportado text[];

comment on column public.fontes.hash_conteudo
  is 'SHA-256 do documento/página na data de coleta, para detectar alterações.';
comment on column public.fontes.trecho_permitido
  is 'Trecho curto reproduzível sob uso justo ou licença; nunca o documento completo.';
comment on column public.fontes.campo_suportado
  is 'Campos que esta fonte pode fundamentar. Ex: {oem, aplicacao, especificacao}.';

-- 3) taxonomia_nos: ícone e campos obrigatórios por categoria
alter table public.taxonomia_nos
  add column if not exists icone text,
  add column if not exists campos_obrigatorios jsonb;

comment on column public.taxonomia_nos.icone
  is 'Slug do ícone canônico para esta categoria (da biblioteca MA Display).';
comment on column public.taxonomia_nos.campos_obrigatorios
  is 'JSON: campos técnicos exigidos para produtos nesta categoria. Ex: {"rosca": true, "altura_mm": true}';

-- =============================================================================
-- DOWN (rollback)
-- =============================================================================
-- alter table public.fabricantes_peca
--   drop column if exists alias_normalizado,
--   drop column if exists ativos_visuais,
--   drop column if exists licenca_uso;
-- drop index if exists fabricantes_peca_alias_idx;
--
-- alter table public.fontes
--   drop column if exists hash_conteudo,
--   drop column if exists trecho_permitido,
--   drop column if exists confianca_estimada,
--   drop column if exists campo_suportado;
--
-- alter table public.taxonomia_nos
--   drop column if exists icone,
--   drop column if exists campos_obrigatorios;
