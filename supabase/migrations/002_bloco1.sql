-- =====================================================================
-- RPG Online - migração 002 (Bloco 1)
-- Execute UMA vez, inteiro, no SQL Editor, DEPOIS do schema.sql e ANTES
-- de publicar o site novo. Só acrescenta objetos: não altera nem apaga
-- tabelas, funções ou dados existentes.
-- =====================================================================
begin;

-- ---------- SUSSURRO DO MESTRE (somente mestre) ----------------------
-- Tabela separada da ficha: o jogador lê a ficha inteira, mas nada daqui.
create table public.sussurros (
  id                  uuid primary key default gen_random_uuid(),
  personagem_id       uuid not null unique references public.personagens(id) on delete cascade,
  segredos            text not null default '' check (char_length(segredos) <= 20000),
  informacoes_ocultas text not null default '' check (char_length(informacoes_ocultas) <= 20000),
  consequencias       text not null default '' check (char_length(consequencias) <= 20000),
  observacoes         text not null default '' check (char_length(observacoes) <= 20000),
  versao              int  not null default 1
);
create trigger b_versao before update on public.sussurros
  for each row execute function public.incrementar_versao();

revoke all on public.sussurros from public, anon, authenticated;
grant select, insert, update, delete on public.sussurros to authenticated;
alter table public.sussurros enable row level security;
create policy mestre on public.sussurros for all to authenticated
  using (public.eh_mestre()) with check (public.eh_mestre());
-- De propósito fora da publicação supabase_realtime: nenhum evento sai daqui.

-- ---------- DANO E CURA SEM APLICAÇÃO DUPLICADA ----------------------
-- Cada clique gera uma chave. Repetir a mesma chave não aplica de novo.
create table public.ajustes_vida (
  chave           uuid primary key,
  participante_id uuid not null,
  delta           int  not null,
  criado_em       timestamptz not null default now()
);
-- Sem grant e sem política: só a função abaixo lê e grava.
revoke all on public.ajustes_vida from public, anon, authenticated;
alter table public.ajustes_vida enable row level security;

create function public.ajustar_vida_unica(p_id uuid, p_delta int, p_chave uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_mestre();
  if p_chave is null or p_id is null or p_delta is null then raise exception 'Valor inválido.'; end if;
  -- Uma chamada simultânea com a mesma chave espera aqui e depois não faz nada.
  insert into public.ajustes_vida (chave, participante_id, delta) values (p_chave, p_id, p_delta)
    on conflict (chave) do nothing;
  if not found then
    if not exists (select 1 from public.ajustes_vida
                    where chave = p_chave and participante_id = p_id and delta = p_delta) then
      raise exception 'Chave de operação já usada em outro ajuste.';
    end if;
    return; -- já aplicado antes
  end if;
  perform public.ajustar_vida(p_id, p_delta); -- se falhar, a chave também é desfeita
end $$;
revoke execute on function public.ajustar_vida_unica(uuid, int, uuid) from public, anon, authenticated;
grant execute on function public.ajustar_vida_unica(uuid, int, uuid) to authenticated;

commit;
