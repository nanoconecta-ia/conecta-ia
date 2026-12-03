-- Tipografia vinculada à versão auditada do layout. Não modifica catálogo ou permissões.
alter table public.loja_layout_versoes add column tipografia text not null default 'ma-display'
  check (tipografia in ('ma-display','moderna','classica'));
create or replace function private.layout_versao_imutavel() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then
   raise exception 'versões do layout são imutáveis' using errcode='23514';
 end if;
 if new.id is distinct from old.id
   or new.loja_id is distinct from old.loja_id
   or new.numero is distinct from old.numero
   or new.blocos is distinct from old.blocos
   or new.intervalo_segundos is distinct from old.intervalo_segundos
   or new.tipografia is distinct from old.tipografia
   or new.criado_por is distinct from old.criado_por
   or new.criado_em is distinct from old.criado_em
   or old.aprovado_em is not null
   or new.aprovado_em is null
   or new.aprovado_por is null
 then
   raise exception 'crie outra versão para mudar o layout' using errcode='23514';
 end if;
 return new;
end $$;
create function public.layout_salvar_versao_com_estilo(p_loja uuid,p_blocos text[],p_intervalo integer,p_tipografia text) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not private.layout_pode_editar(p_loja) then
   raise exception 'somente o lojista pode salvar o layout' using errcode='42501';
 end if;
 insert into public.loja_layout_versoes(loja_id,blocos,intervalo_segundos,criado_por,tipografia)
 values(p_loja,p_blocos,p_intervalo,auth.uid(),p_tipografia) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.layout_salvar_versao_com_estilo(uuid,text[],integer,text) from public,anon,authenticated;
grant execute on function public.layout_salvar_versao_com_estilo(uuid,text[],integer,text) to authenticated;