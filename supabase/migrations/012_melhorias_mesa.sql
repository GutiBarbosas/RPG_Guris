-- 012: golpes de monstro, encontro contra o grupo, recompensa ao encerrar e sussurros para o jogador.
-- Rode depois da 011. Pode rodar mais de uma vez. (Se rodar a 011 de novo, rode a 012 em seguida.)
begin;

-- ---------- GOLPES DOS MONSTROS ---------------------------------------
alter table public.monstros add column if not exists golpes text[] not null default '{}';
alter table public.monstros drop constraint if exists golpes_validos;
alter table public.monstros add constraint golpes_validos check (
  golpes <@ array['forte','queimar','sangrar','envenenar','atordoar','area']::text[] and cardinality(golpes) <= 3);

drop function if exists public.atacar_com_monstro(uuid, uuid);
create or replace function public.atacar_com_monstro(p_ator uuid, p_alvo uuid, p_golpe text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.participantes; t public.participantes; m public.monstros; c public.combates; r public.rolagens;
  v_msg text; v_todas text[] := '{}'; v_alvos uuid[]; v_alvo uuid; v_buff int := 0; e jsonb; d int; v_nome text;
begin
  perform public.exigir_mestre();
  select * into a from public.participantes where id = p_ator;
  if not found or a.monstro_id is null then raise exception 'Este participante não é um monstro em combate.'; end if;
  select * into m from public.monstros where id = a.monstro_id;
  select * into c from public.combates where id = a.combate_id and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  v_alvos := array[p_alvo];

  if p_golpe is not null then
    if not (p_golpe = any(m.golpes)) then raise exception 'Este monstro não tem esse golpe.'; end if;
    e := public._efeitos(a);
    if e ? 'recarga' and c.rodada - (e->>'recarga')::int between 0 and 1 then
      raise exception 'Golpe especial recarregando: use o ataque básico nesta rodada.'; end if;
    v_nome := case p_golpe when 'forte' then 'Golpe pesado' when 'queimar' then 'Golpe em chamas'
      when 'sangrar' then 'Corte profundo' when 'envenenar' then 'Toque venenoso'
      when 'atordoar' then 'Pancada atordoante' else 'Ataque em área' end;
    if p_golpe = 'forte' then v_buff := 3;
    elsif p_golpe = 'area' then
      v_buff := -(m.dano_base / 2);
      select array_agg(id order by nome) into v_alvos from public.participantes
        where combate_id = c.id and tipo = 'personagem' and vida_atual > 0;
      if v_alvos is null then raise exception 'Não há alvos de pé.'; end if;
    end if;
    perform public._log(c.id, format('✨ %s usa %s', a.nome, v_nome));
    perform public._gravar_efeitos(a, e || jsonb_build_object('recarga', c.rodada,
      'buff', coalesce(e->'buff', '{}') || jsonb_build_object('golpe', jsonb_build_object('dano', v_buff))));
  end if;

  foreach v_alvo in array v_alvos loop
    v_msg := public.agir(p_ator, 'atacar', v_alvo);
    v_todas := v_todas || v_msg;
    -- cada alvo do ataque em área é uma rolagem própria dentro da mesma ação
    update public.combates set agiu = false where id = c.id;
    if v_msg like '%de dano' and p_golpe in ('queimar','sangrar','envenenar','atordoar') then
      select * into t from public.participantes where id = v_alvo;
      perform public._motor(true);
      if p_golpe = 'atordoar' then
        d := public._d10() + coalesce((select public._mod(constituicao) from public.personagens where id = t.personagem_id), 0);
      end if;
      if p_golpe <> 'atordoar' or d < 11 then
        perform public._cond(t, case p_golpe when 'queimar' then 'queimadura' when 'sangrar' then 'sangramento'
          when 'envenenar' then 'envenenamento' else 'atordoamento' end);
        perform public._log(c.id, format('%s sofre o efeito de %s', t.nome, v_nome));
      else
        perform public._log(c.id, format('%s resiste ao atordoamento', t.nome));
      end if;
      perform public._motor(false);
    end if;
  end loop;
  update public.combates set agiu = true where id = c.id;

  if p_golpe is not null then
    select * into a from public.participantes where id = p_ator;
    perform public._gravar_efeitos(a, public._efeitos(a) #- '{buff,golpe}');
  end if;
  select * into r from public.rolagens where autor_id = auth.uid() order by id desc limit 1;
  return to_jsonb(r) || jsonb_build_object('mensagem', array_to_string(v_todas, ' · '));
end $$;

-- ---------- ENCONTRO CONTRA O GRUPO ------------------------------------
-- Calibrado por simulação de ataque básico, para grupos de 1 a 5.
create or replace function public.gerar_encontro(p_nome text, p_nivel text, p_capangas int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.personagens; m public.monstros; ids uuid[]; n int := 0; k int; v_id uuid; v_capanga uuid; v_combate uuid;
  s_vida numeric := 0; s_def numeric := 0; s_atk numeric := 0; s_dano numeric := 0; s_res numeric := 0;
  hb numeric; db numeric; hc numeric; dc numeric; i int; v_vida int; v_nome text := left(trim(coalesce(p_nome, '')), 70);
begin
  perform public.exigir_mestre();
  if v_nome = '' then raise exception 'Informe o nome do chefe.'; end if;
  select id into v_combate from public.combates where status = 'ativo';
  -- Grupo: quem está no combate; sem combate, todas as fichas D10.
  for p in select * from public.personagens x where x.sistema = 'd10'
      and (v_combate is null or exists (select 1 from public.participantes q where q.combate_id = v_combate and q.personagem_id = x.id))
      order by x.nome loop
    -- mede a ficha gerando o "mesmo nível" e descartando
    v_id := public.gerar_monstro('_medida', p.id, p_nivel);
    delete from public.monstros where id = v_id returning * into m;
    s_vida := s_vida + m.vida_max; s_def := s_def + m.defesa; s_atk := s_atk + m.bonus_ataque;
    s_dano := s_dano + m.dano_base; s_res := s_res + m.resistencia;
    ids := ids || p.id; n := n + 1;
  end loop;
  if n = 0 then raise exception 'Nenhuma ficha D10 no grupo.'; end if;

  k := least(6, greatest(0, coalesce(p_capangas, n - 1)));
  select x.hb, x.db, x.hc, x.dc into hb, db, hc, dc from (values
    (1, 1.0, 1.0, 0.6, 0.7), (2, 1.6, 1.0, 0.85, 0.9), (3, 2.4, 1.4, 0.65, 1.0),
    (4, 2.4, 1.4, 1.0, 1.0), (5, 2.4, 1.8, 0.85, 1.0)) x(tam, hb, db, hc, dc) where x.tam = least(n, 5);

  v_vida := greatest(1, round(s_vida / n * hb)::int);
  insert into public.monstros (nome, vida_atual, vida_max, defesa, bonus_ataque, dano_base, resistencia, golpes, observacoes)
  values (v_nome, v_vida, v_vida, greatest(1, round(s_def / n)::int), least(15, greatest(-5, round(s_atk / n)::int)),
    least(30, greatest(1, round(s_dano / n * db)::int)), least(15, greatest(-5, round(s_res / n)::int)),
    case when n > 1 then array['forte','area'] else array['forte'] end,
    format('Chefe de encontro para %s jogador(es).', n)) returning id into v_id;

  if k > 0 then
    v_vida := greatest(1, round(s_vida / n * hc)::int);
    insert into public.monstros (nome, vida_atual, vida_max, defesa, bonus_ataque, dano_base, resistencia, observacoes)
    values ('Capanga de ' || v_nome, v_vida, v_vida, greatest(1, round(s_def / n)::int - 1),
      least(15, greatest(-5, round(s_atk / n)::int - 1)), least(30, greatest(1, round(s_dano / n * dc)::int)),
      least(15, greatest(-5, round(s_res / n)::int - 1)), 'Capanga de encontro.') returning id into v_capanga;
  end if;

  if v_combate is null then v_combate := public.iniciar_combate(v_nome, ids, '{}'); end if;
  perform public.adicionar_participante(v_combate, null, v_id);
  for i in 1..k loop perform public.adicionar_participante(v_combate, null, v_capanga); end loop;
  return jsonb_build_object('jogadores', n, 'capangas', k);
end $$;

-- ---------- RECOMPENSA AO ENCERRAR ------------------------------------
create or replace function public.encerrar_com_recompensa(p_combate uuid, p_personagens uuid[],
  p_xp int default 0, p_dinheiro numeric default 0, p_equipamento text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; eq public.equipamentos; v_nomes text := ''; v_nome text; v_partes text[] := '{}';
begin
  perform public.exigir_mestre();
  perform 1 from public.combates where id = p_combate and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  if coalesce(p_xp, 0) < 0 or coalesce(p_xp, 0) > 100000 then raise exception 'XP inválido.'; end if;
  if coalesce(p_dinheiro, 0) < 0 then raise exception 'Dinheiro inválido.'; end if;
  if p_equipamento is not null then
    select * into eq from public.equipamentos where id = p_equipamento and id <> 'desarmado';
    if not found then raise exception 'Item não encontrado.'; end if;
  end if;
  if coalesce(p_xp, 0) > 0 then v_partes := v_partes || format('%s XP', p_xp); end if;
  if coalesce(p_dinheiro, 0) > 0 then v_partes := v_partes || format('%s em dinheiro', p_dinheiro); end if;
  if eq.id is not null then v_partes := v_partes || eq.nome; end if;

  if cardinality(v_partes) > 0 then
    if coalesce(cardinality(p_personagens), 0) = 0 then raise exception 'Escolha quem recebe.'; end if;
    for v_id in select distinct unnest(p_personagens) loop
      if not exists (select 1 from public.participantes where combate_id = p_combate and personagem_id = v_id) then
        raise exception 'Só quem está no combate recebe recompensa.'; end if;
      update public.personagens set xp = xp + coalesce(p_xp, 0), dinheiro = dinheiro + coalesce(p_dinheiro, 0)
        where id = v_id returning nome into v_nome;
      if eq.id is not null then
        insert into public.itens (personagem_id, nome, equipamento_id, descricao) values (v_id, eq.nome, eq.id, eq.efeitos);
      end if;
      v_nomes := concat_ws(', ', nullif(v_nomes, ''), v_nome);
    end loop;
    perform public._log(p_combate, format('🏆 Recompensa para %s: %s cada', v_nomes, array_to_string(v_partes, ', ')));
  end if;
  perform public.encerrar_combate(p_combate);
end $$;

-- ---------- SUSSURROS PARA O JOGADOR ----------------------------------
-- Diferente de "sussurros" (anotações secretas, só do mestre): o dono da ficha lê.
create table if not exists public.recados (
  id bigint generated always as identity primary key,
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 1 and 2000),
  criado_em timestamptz not null default now());
revoke all on public.recados from public, anon, authenticated;
grant select, insert, delete on public.recados to authenticated;
alter table public.recados enable row level security;
drop policy if exists ver on public.recados;
create policy ver on public.recados for select to authenticated using (public.eh_mestre() or public.eh_dono(personagem_id));
drop policy if exists mestre on public.recados;
create policy mestre on public.recados for all to authenticated using (public.eh_mestre()) with check (public.eh_mestre());
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'recados') then
    alter publication supabase_realtime add table public.recados;
  end if;
end $$;

-- ---------- CENÁRIO DA CENA --------------------------------------------
-- O site usa "cena_config", que nenhum arquivo anterior criava. Não mexe se já existir.
do $$ begin
  if to_regclass('public.cena_config') is null then
    create table public.cena_config (id int primary key check (id = 1), fundo text not null default 'fundo-praca'
      check (fundo ~ '^[a-z0-9-]{1,40}$'));
    insert into public.cena_config (id) values (1);
    revoke all on public.cena_config from public, anon, authenticated;
    grant select, update on public.cena_config to authenticated;
    alter table public.cena_config enable row level security;
    create policy ver on public.cena_config for select to authenticated using (public.eh_ativo());
    create policy mestre on public.cena_config for update to authenticated using (public.eh_mestre()) with check (public.eh_mestre());
    alter publication supabase_realtime add table public.cena_config;
  end if;
end $$;

revoke all on function public.atacar_com_monstro(uuid, uuid, text), public.gerar_encontro(text, text, int),
  public.encerrar_com_recompensa(uuid, uuid[], int, numeric, text) from public, anon;
grant execute on function public.atacar_com_monstro(uuid, uuid, text), public.gerar_encontro(text, text, int),
  public.encerrar_com_recompensa(uuid, uuid[], int, numeric, text) to authenticated;
commit;
