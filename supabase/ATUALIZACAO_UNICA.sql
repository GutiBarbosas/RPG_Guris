-- ATUALIZAÇÃO ÚNICA (005 + 006). Pode rodar mais de uma vez: só cria o que falta.
do $atualizacao$
begin
if to_regclass('public.cena_pecas') is null then
create table public.cena_pecas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) <= 120),
  lado text not null check (lado in ('jogador','inimigo')),
  x real not null, y real not null, h real not null check (h > 0 and h <= 100),
  dados text not null check (char_length(dados) <= 400000
    and (dados like 'data:image/%' or dados like 'img/cena/%'))
);
revoke all on public.cena_pecas from public, anon, authenticated;
grant select, insert, update, delete on public.cena_pecas to authenticated;
alter table public.cena_pecas enable row level security;
create policy ver on public.cena_pecas for select to authenticated using (public.eh_ativo());
create policy mestre on public.cena_pecas for all to authenticated
  using (public.eh_mestre()) with check (public.eh_mestre());
alter publication supabase_realtime add table public.cena_pecas;
insert into public.cena_pecas (nome,lado,x,y,h,dados) values
('Nami','jogador',5.68,66.74,26.04,'img/cena/nami.webp'),
('Sanji','jogador',17.82,51.01,23.17,'img/cena/sanji.webp'),
('Zoro','jogador',24.82,60.04,24.44,'img/cena/zoro.webp'),
('Luffy','jogador',34.57,69.08,23.38,'img/cena/luffy.webp'),
('P1','inimigo',59.81,51.75,20.40,'img/cena/p1.webp'),
('P2','inimigo',70.57,60.79,20.94,'img/cena/p2.webp'),
('Capitao','inimigo',81.46,73.11,26.35,'img/cena/capitao.webp');
end if;
if not exists (select 1 from information_schema.columns where table_schema='public'
               and table_name='cena_pecas' and column_name='dono_id') then
alter table public.cena_pecas add column dono_id uuid references public.perfis(id) on delete set null;
create unique index cena_um_por_jogador on public.cena_pecas (dono_id) where dono_id is not null;
create policy jogador_cria on public.cena_pecas for insert to authenticated
  with check (public.eh_ativo() and dono_id = auth.uid() and lado = 'jogador');
create policy jogador_move on public.cena_pecas for update to authenticated
  using (public.eh_ativo() and dono_id = auth.uid())
  with check (public.eh_ativo() and dono_id = auth.uid() and lado = 'jogador');
create policy jogador_remove on public.cena_pecas for delete to authenticated
  using (public.eh_ativo() and dono_id = auth.uid());
end if;
end $atualizacao$;

-- Resultado: cena_ok deve ser true.
select to_regclass('public.cena_pecas') is not null as cena_ok;
