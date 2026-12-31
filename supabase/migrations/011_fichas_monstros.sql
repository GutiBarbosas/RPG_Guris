-- 011: fichas de monstros geradas por força relativa a um jogador + dados no log do combate.
-- Pode ser rodada de novo sem duplicar. Rode depois da 010.

-- Gera um monstro a partir da ficha de um jogador.
create or replace function public.gerar_monstro(p_nome text, p_personagem uuid, p_nivel text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p public.personagens; arma public.equipamentos; v_id uuid; v_rotulo text;
  f_vida numeric; f_dano numeric; a_def int; a_atk int; v_attr int; v_prof int := 0; v_dano int; v_vida int;
begin
  perform public.exigir_mestre();
  if coalesce(trim(p_nome), '') = '' then raise exception 'Informe o nome do monstro.'; end if;
  select * into p from public.personagens where id = p_personagem;
  if not found then raise exception 'Personagem não encontrado.'; end if;

  select n.rotulo, n.vida, n.dano, n.def, n.atk into v_rotulo, f_vida, f_dano, a_def, a_atk
    from (values ('muito_fraco', 'Muito fraco', 0.55, 0.6, -1, -1), ('fraco', 'Fraco', 0.8, 0.85, 0, -1),
                 ('igual', 'Mesmo nível', 1.0, 1.0, 0, 0), ('forte', 'Forte', 1.15, 1.1, 0, 0),
                 ('muito_forte', 'Muito forte', 1.3, 1.2, 0, 0), ('impossivel', 'Impossível', 2.2, 1.6, 1, 1)
         ) n(id, rotulo, vida, dano, def, atk) where n.id = p_nivel;
  if not found then raise exception 'Nível de força inválido.'; end if;

  -- Ataque básico do jogador, com a mesma conta usada em "agir".
  select e.* into arma from public.itens i join public.equipamentos e on e.id = i.equipamento_id
    where i.personagem_id = p.id and i.equipado and e.espaco = 'arma' order by e.dano desc limit 1;
  if arma.id is null then select * into arma from public.equipamentos where id = 'desarmado'; end if;
  v_attr := public._mod((to_jsonb(p)->>arma.atributo)::int);
  select coalesce(max(grau), 0) into v_prof from public.proficiencias where personagem_id = p.id and pericia_id = arma.pericia;
  v_dano := arma.dano + case when arma.fogo then floor(v_attr / 2.0)::int else v_attr end + v_prof / 2;
  if p.sistema = 'd10' then
    v_dano := v_dano + public._j(public._bonus(p), 'dano');
    a_atk := a_atk + public._j(public._bonus(p), 'acerto');
  end if;
  v_vida := greatest(1, round(p.vida_max * f_vida)::int);

  insert into public.monstros (nome, vida_atual, vida_max, defesa, bonus_ataque, dano_base, resistencia, observacoes)
  values (left(trim(p_nome), 80), v_vida, v_vida, greatest(1, p.defesa + a_def),
          least(15, greatest(-5, v_attr + v_prof + a_atk)),
          least(30, greatest(1, round(v_dano * f_dano)::int)),
          least(15, greatest(-5, public._mod(p.constituicao) + a_def)),
          format('Gerado como %s em relação a %s.', v_rotulo, p.nome))
  returning id into v_id;
  return v_id;
end $$;

-- Teste solto da ficha do monstro (não causa dano).
create or replace function public.rolar_monstro(p_monstro uuid, p_teste text, p_secreta boolean default false)
returns public.rolagens language plpgsql security definer set search_path = '' as $$
declare m public.monstros; v_bonus int; v_desc text;
begin
  perform public.exigir_mestre();
  select * into m from public.monstros where id = p_monstro;
  if not found then raise exception 'Monstro não encontrado.'; end if;
  case p_teste
    when 'ataque' then v_bonus := m.bonus_ataque; v_desc := 'Teste de ataque';
    when 'resistencia' then v_bonus := m.resistencia; v_desc := 'Resistência';
    when 'iniciativa' then v_bonus := m.resistencia; v_desc := 'Iniciativa (teste)';
    else raise exception 'Teste inválido.';
  end case;
  return public._registrar(m.nome, public._d10(), v_bonus, v_desc, coalesce(p_secreta, false));
end $$;

-- Ataque real do monstro na vez dele: usa "agir" (acerto, dano, vida) e devolve o dado.
create or replace function public.atacar_com_monstro(p_ator uuid, p_alvo uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_msg text; r public.rolagens;
begin
  perform public.exigir_mestre();
  if not exists (select 1 from public.participantes where id = p_ator and monstro_id is not null) then
    raise exception 'Este participante não é um monstro em combate.'; end if;
  v_msg := public.agir(p_ator, 'atacar', p_alvo);
  select * into r from public.rolagens where autor_id = auth.uid() order by id desc limit 1;
  return to_jsonb(r) || jsonb_build_object('mensagem', v_msg);
end $$;

-- Toda rolagem pública com descrição aparece também nos acontecimentos do combate.
create or replace function public.rolagem_no_combate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_combate uuid;
begin
  if new.privada or coalesce(new.descricao, '') = '' then return new; end if;
  select id into v_combate from public.combates where status = 'ativo';
  if v_combate is not null then
    perform public._log(v_combate, format('🎲 %s · %s: D%s [%s] %s %s = %s', new.autor_nome, new.descricao, new.dado,
      new.resultados[1], case when new.modificador < 0 then '−' else '+' end, abs(new.modificador), new.total));
  end if;
  return new;
end $$;
drop trigger if exists no_combate on public.rolagens;
create trigger no_combate after insert on public.rolagens for each row execute function public.rolagem_no_combate();

revoke all on function public.gerar_monstro(text, uuid, text), public.rolar_monstro(uuid, text, boolean),
  public.atacar_com_monstro(uuid, uuid), public.rolagem_no_combate() from public, anon;
grant execute on function public.gerar_monstro(text, uuid, text), public.rolar_monstro(uuid, text, boolean),
  public.atacar_com_monstro(uuid, uuid) to authenticated;
