-- Reconciliação de drift: schema observado em produção 2026-12-02.
-- Somente cria objetos ausentes; jamais modifica tabelas, dados, grants ou RLS existentes.
-- Em banco novo, reproduz ACL de produção (somente proprietário e service_role).
-- Sem seed. Não aplicar na produção sem revisão explícita.
do $ddl$
begin
  if to_regclass('public.marca_aliases') is null then
    create table if not exists public.marca_aliases (
    id uuid default gen_random_uuid() not null,
    loja_id uuid not null,
    marca_id uuid not null,
    nome_alias text not null,
    nome_normalizado text not null,
    evidencia text,
    estado text default 'a_confirmar'::text not null,
    revisado_por text,
    revisado_em timestamp with time zone,
    constraint marca_aliases_estado_check CHECK ((estado = ANY (ARRAY['a_confirmar'::text, 'aprovado'::text, 'rejeitado'::text]))),
    constraint marca_aliases_loja_id_fkey FOREIGN KEY (loja_id) REFERENCES public.lojas(id) ON DELETE CASCADE,
    constraint marca_aliases_marca_id_fkey FOREIGN KEY (marca_id) REFERENCES public.marcas(id) ON DELETE CASCADE,
    constraint marca_aliases_pkey PRIMARY KEY (id),
    constraint marca_aliases_prova CHECK (((estado <> 'aprovado'::text) OR ((NULLIF(btrim(evidencia), ''::text) IS NOT NULL) AND (revisado_por IS NOT NULL) AND (revisado_em IS NOT NULL))))
    );
    alter table public.marca_aliases enable row level security;
    revoke all on public.marca_aliases from public,anon,authenticated;
    grant select,insert,update,delete,truncate,references,trigger on public.marca_aliases to service_role;
    create unique index if not exists marca_alias_unico_loja on public.marca_aliases(loja_id,nome_normalizado);
  end if;
  if to_regclass('public.marca_identidade_publica') is null then
    create table if not exists public.marca_identidade_publica (
    marca_id uuid not null,
    loja_id uuid not null,
    logo_png_url text,
    logo_fonte text,
    logo_direitos text,
    site_oficial text,
    status text default 'a_confirmar'::text not null,
    atualizado_em timestamp with time zone default now() not null,
    constraint marca_identidade_logo_check CHECK (((status <> 'aprovado'::text) OR (logo_png_url IS NULL) OR ((logo_png_url ~~ 'https://%'::text) AND (NULLIF(btrim(logo_direitos), ''::text) IS NOT NULL) AND (NULLIF(btrim(logo_fonte), ''::text) IS NOT NULL)))),
    constraint marca_identidade_publica_loja_id_fkey FOREIGN KEY (loja_id) REFERENCES public.lojas(id) ON DELETE CASCADE,
    constraint marca_identidade_publica_marca_id_fkey FOREIGN KEY (marca_id) REFERENCES public.marcas(id) ON DELETE CASCADE,
    constraint marca_identidade_publica_pkey PRIMARY KEY (marca_id),
    constraint marca_identidade_publica_status_check CHECK ((status = ANY (ARRAY['a_confirmar'::text, 'aprovado'::text, 'rejeitado'::text])))
    );
    alter table public.marca_identidade_publica enable row level security;
    revoke all on public.marca_identidade_publica from public,anon,authenticated;
    grant select,insert,update,delete,truncate,references,trigger on public.marca_identidade_publica to service_role;
  end if;
  if to_regclass('public.veiculo_midias') is null then
    create table if not exists public.veiculo_midias (
    id uuid default gen_random_uuid() not null,
    loja_id uuid not null,
    modelo_id uuid,
    aplicacao_id uuid,
    montadora_id uuid not null,
    ano_inicial integer,
    ano_final integer,
    foto_png_url text,
    foto_fonte text,
    foto_licenca text,
    foto_autor text,
    foto_ajustes text,
    foto_fundo_transparente boolean default false not null,
    foto_aprovada boolean default false not null,
    logo_png_url text,
    logo_fonte text,
    logo_direito_uso text,
    logo_aprovado boolean default false not null,
    status text default 'a_confirmar'::text not null,
    atualizado_em timestamp with time zone default now() not null,
    constraint veiculo_midias_alvo_check CHECK (((modelo_id IS NOT NULL) <> (aplicacao_id IS NOT NULL))),
    constraint veiculo_midias_aplicacao_id_fkey FOREIGN KEY (aplicacao_id) REFERENCES public.produto_aplicacoes(id),
    constraint veiculo_midias_foto_check CHECK (((NOT foto_aprovada) OR ((status = 'aprovado'::text) AND foto_fundo_transparente AND (foto_png_url ~~ 'https://%'::text) AND (lower("right"(split_part(foto_png_url, '?'::text, 1), 4)) = '.png'::text) AND (NULLIF(btrim(foto_fonte), ''::text) IS NOT NULL) AND (NULLIF(btrim(foto_licenca), ''::text) IS NOT NULL) AND (NULLIF(btrim(foto_autor), ''::text) IS NOT NULL)))),
    constraint veiculo_midias_logo_check CHECK (((NOT logo_aprovado) OR ((status = 'aprovado'::text) AND (logo_png_url ~~ 'https://%'::text) AND (lower("right"(split_part(logo_png_url, '?'::text, 1), 4)) = '.png'::text) AND (NULLIF(btrim(logo_fonte), ''::text) IS NOT NULL) AND (NULLIF(btrim(logo_direito_uso), ''::text) IS NOT NULL)))),
    constraint veiculo_midias_loja_id_fkey FOREIGN KEY (loja_id) REFERENCES public.lojas(id) ON DELETE CASCADE,
    constraint veiculo_midias_modelo_id_fkey FOREIGN KEY (modelo_id) REFERENCES public.modelos(id),
    constraint veiculo_midias_montadora_id_fkey FOREIGN KEY (montadora_id) REFERENCES public.montadoras(id),
    constraint veiculo_midias_periodo_check CHECK ((((ano_inicial IS NULL) OR ((ano_inicial >= 1950) AND (ano_inicial <= 2100))) AND ((ano_final IS NULL) OR ((ano_final >= 1950) AND (ano_final <= 2100))) AND ((ano_inicial IS NULL) OR (ano_final IS NULL) OR (ano_final >= ano_inicial)))),
    constraint veiculo_midias_pkey PRIMARY KEY (id),
    constraint veiculo_midias_status_check CHECK ((status = ANY (ARRAY['a_confirmar'::text, 'aprovado'::text, 'rejeitado'::text])))
    );
    alter table public.veiculo_midias enable row level security;
    revoke all on public.veiculo_midias from public,anon,authenticated;
    grant select,insert,update,delete,truncate,references,trigger on public.veiculo_midias to service_role;
    create index if not exists veiculo_midias_por_modelo on public.veiculo_midias(loja_id,modelo_id) where status='aprovado';
    create index if not exists veiculo_midias_por_aplicacao on public.veiculo_midias(loja_id,aplicacao_id) where status='aprovado';
  end if;
end $ddl$;
