-- Cena ilustrativa do combate. Execute UMA vez no SQL Editor. Só acrescenta.
begin;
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
commit;
