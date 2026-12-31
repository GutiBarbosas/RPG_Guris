-- 015: aba Mestre (memória da campanha, capítulos e anotações da sessão).
-- Tudo aqui é SOMENTE do mestre. Pode ser executado mais de uma vez.
create table if not exists public.mestre_memoria (
  id int primary key check (id = 1),
  texto text not null default '' check (char_length(texto) <= 20000),
  versao int not null default 1);
insert into public.mestre_memoria (id) values (1) on conflict do nothing;

create table if not exists public.mestre_capitulos (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  texto text not null check (char_length(texto) <= 40000),
  estado text not null default 'rascunho' check (estado in ('rascunho','andamento','concluido')),
  cenas_feitas text[] not null default '{}',
  versao int not null default 1,
  criado_em timestamptz not null default now());
create unique index if not exists um_capitulo_em_andamento on public.mestre_capitulos (estado) where estado = 'andamento';

create table if not exists public.mestre_notas (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('Fato','NPC','Pista','Decisão','Ponta solta','Resumo')),
  texto text not null check (char_length(btrim(texto)) between 1 and 6000),
  resolvida boolean not null default false,
  criado_em timestamptz not null default now());

do $$
declare t text;
begin
  foreach t in array array['mestre_memoria','mestre_capitulos','mestre_notas'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists mestre on public.%I', t);
    execute format('create policy mestre on public.%I for all to authenticated using (public.eh_mestre()) with check (public.eh_mestre())', t);
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
grant select, update on public.mestre_memoria to authenticated;
grant select, insert, update, delete on public.mestre_capitulos, public.mestre_notas to authenticated;

drop trigger if exists b_versao on public.mestre_memoria;
create trigger b_versao before update on public.mestre_memoria for each row execute function public.incrementar_versao();
drop trigger if exists b_versao on public.mestre_capitulos;
create trigger b_versao before update on public.mestre_capitulos for each row execute function public.incrementar_versao();

-- Só um capítulo fica em andamento: o anterior volta para rascunho.
create or replace function public.abrir_capitulo(p_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.eh_mestre() then raise exception 'Apenas o mestre pode fazer isso.' using errcode = '42501'; end if;
  if not exists (select 1 from public.mestre_capitulos where id = p_id) then raise exception 'Capítulo não encontrado.'; end if;
  update public.mestre_capitulos set estado = 'rascunho' where estado = 'andamento' and id <> p_id;
  update public.mestre_capitulos set estado = 'andamento' where id = p_id;
end $$;

create or replace function public.marcar_cena(p_id bigint, p_cena text, p_feita boolean) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.eh_mestre() then raise exception 'Apenas o mestre pode fazer isso.' using errcode = '42501'; end if;
  update public.mestre_capitulos set cenas_feitas = case when p_feita
    then array_append(array_remove(cenas_feitas, p_cena), p_cena) else array_remove(cenas_feitas, p_cena) end
  where id = p_id;
end $$;

revoke all on function public.abrir_capitulo(bigint), public.marcar_cena(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.abrir_capitulo(bigint), public.marcar_cena(bigint, text, boolean) to authenticated;
