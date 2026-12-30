-- Cena: cada jogador controla um único personagem. Execute UMA vez, depois da 005.
begin;
alter table public.cena_pecas add column dono_id uuid references public.perfis(id) on delete set null;
create unique index cena_um_por_jogador on public.cena_pecas (dono_id) where dono_id is not null;
create policy jogador_cria on public.cena_pecas for insert to authenticated
  with check (public.eh_ativo() and dono_id = auth.uid() and lado = 'jogador');
create policy jogador_move on public.cena_pecas for update to authenticated
  using (public.eh_ativo() and dono_id = auth.uid())
  with check (public.eh_ativo() and dono_id = auth.uid() and lado = 'jogador');
create policy jogador_remove on public.cena_pecas for delete to authenticated
  using (public.eh_ativo() and dono_id = auth.uid());
commit;
