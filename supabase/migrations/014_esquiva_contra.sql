-- 014: esquiva do mestre (80%), contra-ataque, Intervir e ficha do mestre.
-- Rode depois da 013. Pode rodar mais de uma vez. Se rodar de novo a 012 ou a 013, rode a 014 em seguida.
begin;
alter table public.combates add column if not exists usos jsonb not null default '{}';

create table if not exists public.esquiva_mestre (
  personagem_id uuid primary key references public.personagens(id) on delete cascade);
alter table public.esquiva_mestre enable row level security;
revoke all on public.esquiva_mestre from anon, authenticated;
grant select on public.esquiva_mestre to authenticated;
drop policy if exists ver on public.esquiva_mestre;
create policy ver on public.esquiva_mestre for select to authenticated using (public.eh_ativo());

create or replace function public.definir_esquiva(p_personagem uuid, p_ativa boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_mestre();
  if p_ativa then insert into public.esquiva_mestre values (p_personagem) on conflict do nothing;
  else delete from public.esquiva_mestre where personagem_id = p_personagem; end if;
end $$;

-- O mestre também pode ter a própria ficha.
create or replace function public.criar_personagem(p_dono uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_dono uuid := coalesce(p_dono, auth.uid()); v_id uuid;
begin
  if not public.eh_ativo() or (v_dono <> auth.uid() and not public.eh_mestre()) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  if not (v_dono = auth.uid() and public.eh_mestre())
     and not exists (select 1 from public.perfis where id = v_dono and papel = 'jogador' and ativo) then
    raise exception 'A ficha precisa pertencer a um jogador ativo.';
  end if;
  insert into public.personagens (dono_id) values (v_dono) returning id into v_id;
  return v_id;
end $$;

create or replace function public.agir(p_ator uuid, p_acao text, p_alvo uuid default null, p_habilidade text default null, p_item uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  a public.participantes; t public.participantes; c public.combates; p public.personagens; m public.monstros;
  h public.habilidades; eq public.equipamentos; it public.itens; fx jsonb := '{}'; e jsonb; d int; v_attr int := 0; v_prof int := 0;
  v_bonus int; v_def int; v_base int; v_dano int; v_msg text; v_fogo boolean := false; v_haki boolean; v_red int; v_dc int; v_res int; v_livre boolean := false; v_turnos int;
  v_reac text := coalesce(current_setting('rpg.reacao', true), ''); v_rd int; v_bd int; v_disp text;
  v_contra boolean := coalesce(current_setting('rpg.contra', true), '') = '1'; v_marcado boolean := false; v_errou boolean;
begin
  select * into a from public.participantes where id = p_ator;
  if not found or not public._pode_agir(a) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into c from public.combates where id = a.combate_id and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  if c.pendente is not null then raise exception 'Aguardando a reação do alvo.'; end if;
  if p_acao in ('defender','esquivar') then raise exception 'Defender e Desviar agora são reações a um ataque.'; end if;
  if not v_contra and c.vez is distinct from a.id then raise exception 'Não é a vez de %.', a.nome; end if;
  if not v_contra and c.agiu and p_acao <> 'habilidade' then raise exception 'A ação deste turno já foi usada.'; end if;
  if a.vida_atual = 0 then raise exception '% está inconsciente.', a.nome; end if;
  if exists (select 1 from public.condicoes x where (public._efeitos(a)->'cond') ? x.id and public._j(x.efeito,'sem_acao') = 1) then
    raise exception '% não pode agir.', a.nome; end if;
  if p_alvo is not null then
    select * into t from public.participantes where id = p_alvo and combate_id = a.combate_id;
    if not found then raise exception 'Alvo inválido.'; end if;
  end if;
  if a.personagem_id is not null then
    select * into p from public.personagens where id = a.personagem_id for update; perform public._exigir_d10(p);
  else select * into m from public.monstros where id = a.monstro_id; end if;
  perform public._motor(true);

  if p_acao = 'defender' then
    e := public._efeitos(a);
    e := e || jsonb_build_object('buff', coalesce(e->'buff','{}') || '{"defesa":{"reducao":3,"turnos":1}}'::jsonb);
    perform public._gravar_efeitos(a, e);
    if a.personagem_id is not null then update public.personagens set vigor_atual = least(vigor_max, vigor_atual + 2) where id = p.id; end if;
    v_msg := format('%s se defende (-3 de dano até o próximo turno, +2 de Vigor)', a.nome);
  elsif p_acao = 'esquivar' then
    e := public._efeitos(a);
    if (e->'cond') ? 'imobilizacao' then raise exception 'Imobilizado não pode esquivar.'; end if;
    e := e || jsonb_build_object('buff', coalesce(e->'buff','{}') || '{"esquiva":{"def":3,"turnos":1}}'::jsonb);
    perform public._gravar_efeitos(a, e);
    v_msg := format('%s esquiva (+3 DEF até o próximo turno)', a.nome);
  elsif p_acao = 'item' then
    select * into it from public.itens where id = p_item and personagem_id = a.personagem_id and quantidade > 0 for update;
    if not found then raise exception 'Item indisponível.'; end if;
    select * into eq from public.equipamentos where id = it.equipamento_id and espaco = 'consumivel';
    if not found then raise exception 'Este item não é um consumível do catálogo.'; end if;
    if t.id is null then t := a; end if;
    update public.itens set quantidade = quantidade - 1 where id = it.id;
    v_msg := format('%s usa %s em %s', a.nome, eq.nome, t.nome);
    if eq.bonus ? 'remove' then
      e := public._efeitos(t) #- array['cond', eq.bonus->>'remove']; perform public._gravar_efeitos(t, e);
    end if;
    if public._j(eq.bonus,'cura') > 0 then perform public._vida(t, public._j(eq.bonus,'cura')); end if;
  elsif p_acao in ('atacar','habilidade') then
    if p_acao = 'habilidade' then
      if a.personagem_id is null then raise exception 'Monstros usam ataque básico.'; end if;
      select * into h from public._habilidades(p) x where x.id = p_habilidade;
      if not found then raise exception 'Habilidade não disponível.'; end if;
      fx := h.efeito;
      if fx->>'tipo' in ('passivo','narrativo') then raise exception 'Essa habilidade não é usada como ação.'; end if;
      if h.origem = 'fruta' and (p.efeitos->'cond') ?| array['kairouseki','submerso'] then raise exception 'O poder da fruta está anulado.'; end if;
      v_livre := fx->>'tipo' = 'efeito' and fx->>'alvo' = 'si';
      if c.agiu and not v_livre then raise exception 'A ação deste turno já foi usada.'; end if;
      if v_livre and coalesce(public._efeitos(a)->'buff','{}') ? 'livre' then raise exception 'Só um bônus próprio por turno.'; end if;
      if p.vigor_atual < h.vigor then raise exception 'Vigor insuficiente (% de %).', p.vigor_atual, h.vigor; end if;
      update public.personagens set vigor_atual = vigor_atual - h.vigor where id = p.id;
    end if;
    -- Arma equipada (a de maior dano); sem arma, golpe desarmado (leve, 3).
    if a.personagem_id is not null then
      select x.* into eq from public.itens i join public.equipamentos x on x.id = i.equipamento_id
        where i.personagem_id = p.id and i.equipado and x.espaco = 'arma' and (p_item is null or i.id = p_item)
        order by x.dano desc limit 1;
      if eq.id is null then select * into eq from public.equipamentos where id = 'desarmado'; end if;
      v_attr := public._mod((to_jsonb(p)->>coalesce(fx->>'atributo', eq.atributo))::int);
      select coalesce(max(grau),0) into v_prof from public.proficiencias where personagem_id = p.id and pericia_id = eq.pericia;
      v_fogo := eq.fogo and not fx ? 'atributo';
    end if;

    if fx->>'tipo' = 'cura' then
      if t.id is null then t := a; end if;
      v_dano := public._j(fx,'valor') + greatest(0, public._mod((to_jsonb(p)->>coalesce(fx->>'atributo','inteligencia'))::int)) + public._valor(a,'cura') + p.nivel / 2;
      perform public._vida(t, v_dano);
      if fx ? 'remove' then
        e := public._efeitos(t) #- array['cond', fx->>'remove']; perform public._gravar_efeitos(t, e);
      end if;
      v_msg := format('%s usa %s: %s recupera %s PV', a.nome, h.nome, t.nome, v_dano);
    elsif fx->>'tipo' = 'efeito' then
      if fx->>'alvo' = 'si' then t := a; end if;
      if t.id is null then raise exception 'Escolha um alvo.'; end if;
      v_res := null;
      if fx ? 'resiste' then
        v_dc := 8 + public._mod((to_jsonb(p)->>coalesce(fx->>'atributo','carisma'))::int) + p.nivel / 3;
        d := public._d10();
        v_res := d + case when t.personagem_id is null then (select resistencia from public.monstros where id = t.monstro_id)
                 else (select public._mod((to_jsonb(q)->>(fx->>'resiste'))::int) from public.personagens q where q.id = t.personagem_id) end;
      end if;
      if v_res is not null and d <> 1 and (d = 10 or v_res >= v_dc) then
        v_msg := format('%s usa %s: %s resiste (%s contra %s)', a.nome, h.nome, t.nome, v_res, v_dc);
      else
        if fx ? 'condicao' then perform public._cond(t, fx->>'condicao', (fx->>'turnos')::int); end if;
        if fx ?| array['def','acerto','dano','reducao','haki'] then
          e := public._efeitos(t);
          e := e || jsonb_build_object('buff', coalesce(e->'buff','{}') || jsonb_build_object(h.id, (fx - 'tipo' - 'alvo' - 'condicao')
            || case when not v_livre and fx ?| array['acerto','dano'] then jsonb_build_object('turnos', public._j(fx,'turnos') + 1) else '{}'::jsonb end));
          if v_livre then e := jsonb_set(e, '{buff,livre}', '{"turnos":1}'); end if;
          perform public._gravar_efeitos(t, e);
        end if;
        v_msg := format('%s usa %s em %s', a.nome, h.nome, t.nome);
      end if;
    else -- ataque
      if t.id is null or t.id = a.id then raise exception 'Escolha um alvo.'; end if;
      e := public._efeitos(a);
      v_haki := coalesce((select bool_or(public._j(b.value,'haki') = 1) from jsonb_each(coalesce(e->'buff','{}')) b), false)
                or public._j(fx,'haki') = 1;
      v_bonus := case when a.personagem_id is null then m.bonus_ataque else v_attr + v_prof end
                 + public._valor(a,'acerto') + public._j(fx,'acerto');
      -- Alvo jogador escolhe a reação antes dos dados; o Vigor só é gasto na resolução.
      if v_reac = '' and public._pode_reagir(t) then
        if p_acao = 'habilidade' then update public.personagens set vigor_atual = vigor_atual + h.vigor where id = p.id; end if;
        update public.combates set pendente = jsonb_build_object('ator', p_ator, 'alvo', t.id, 'acao', p_acao,
          'hab', p_habilidade, 'item', p_item, 'contra', v_contra, 'texto', format('%s ataca %s%s', a.nome, t.nome, coalesce(' com ' || h.nome, ''))) where id = c.id;
        perform public._motor(false);
        return format('%s ataca %s: aguardando a reação', a.nome, t.nome);
      end if;
      -- Disputa: D10 do defensor + Constituição (Defender) ou Destreza (Desviar, +1); equipamentos e bônus de DEF somam.
      if t.personagem_id is null then v_bd := public._def(t) - 7;
      else select public._def(t) - 7 - public._mod(q.destreza)
                  + case when v_reac = 'defender' then public._mod(q.constituicao) else public._mod(q.destreza) end
                  + case when v_reac = 'esquivar' then 2 else 0 end
             into v_bd from public.personagens q where q.id = t.personagem_id;
      end if;
      v_bd := v_bd - public._j(fx,'ignora_def');
      v_rd := public._d10();
      perform public._registrar(t.nome, v_rd, v_bd, format('Reação contra %s', a.nome));
      d := public._d10();
      perform public._registrar(a.nome, d, v_bonus, format('Ataque contra %s', t.nome));
      v_disp := format(' [%s + %s = %s × %s + %s = %s]', d, v_bonus, d + v_bonus, v_rd, v_bd, v_rd + v_bd);
      v_errou := d = 1 or (d <> 10 and d + v_bonus <= v_rd + v_bd);
      -- Esquiva do mestre: só o dado do defensor decide (3 a 10 escapa = 80%).
      v_marcado := v_reac = 'esquivar' and exists (select 1 from public.esquiva_mestre z where z.personagem_id = t.personagem_id);
      if v_marcado then v_errou := v_rd >= 3; v_disp := format(' [esquiva: tirou %s, escapa com 3 ou mais]', v_rd); end if;
      if v_errou then
        v_msg := format('%s ataca %s%s%s: %s', a.nome, t.nome, coalesce(' com ' || h.nome, ''), v_disp,
                        case when d = 1 then 'FALHA CRÍTICA (-2 DEF até o próximo turno)' else 'errou' end);
        if d = 1 then
          e := e || jsonb_build_object('buff', coalesce(e->'buff','{}') || '{"abertura":{"def":-2,"turnos":1}}'::jsonb);
          perform public._gravar_efeitos(a, e);
        end if;
        -- Desviou com 8+ no dado: ganha um contra-ataque (um por rodada, sem contra do contra).
        if v_reac = 'esquivar' and v_rd >= 8 and not v_contra and t.personagem_id is not null
           and coalesce(c.usos->>('contra:' || t.id), '') <> c.rodada::text then
          update public.combates set pendente = jsonb_build_object('tipo', 'contra', 'ator', t.id, 'alvo', a.id,
            'texto', format('%s desviou e pode contra-atacar %s', t.nome, a.nome)) where id = c.id;
        end if;
      else
        if a.personagem_id is null then v_dano := m.dano_base;
        else
          v_base := eq.dano + case public._j(fx,'dano') when 5 then 2 when 7 then 4 else 0 end;
          v_dano := v_base + case when v_fogo then floor(v_attr / 2.0)::int else v_attr end + v_prof / 2;
        end if;
        v_dano := v_dano + public._valor(a,'dano') + public._j(fx,'bonus_dano') + case when d = 10 then 3 else 0 end;
        -- Redução: defesa ativa sempre vale; passivas (ex.: Logia) são atravessadas por Haki.
        e := public._efeitos(t);
        v_red := coalesce((select sum(public._j(b.value,'reducao')) from jsonb_each(coalesce(e->'buff','{}')) b), 0);
        if not v_haki then v_red := greatest(v_red, public._valor(t,'reducao')); end if;
        if v_reac = 'defender' then v_red := v_red + case when v_rd >= 8 then 5 else 3 end; end if;
        v_dano := greatest(1, v_dano - v_red);
        perform public._vida(t, -v_dano);
        if fx ? 'condicao' and exists (select 1 from public.participantes where id = t.id and vida_atual > 0) then
          v_dc := 8 + v_attr + coalesce(p.nivel,0) / 3; v_res := public._d10()
            + case when t.personagem_id is null then coalesce((select resistencia from public.monstros where id = t.monstro_id),0)
              else (select public._mod(q.constituicao) from public.personagens q where q.id = t.personagem_id) end;
          if fx->>'condicao' <> 'atordoamento' or v_res < v_dc then
            perform public._cond(t, fx->>'condicao', (fx->>'turnos')::int); end if;
        end if;
        v_msg := format('%s ataca %s%s%s: %s%s de dano', a.nome, t.nome, coalesce(' com ' || h.nome, ''), v_disp,
                        case when d = 10 then 'CRÍTICO, ' else '' end, v_dano);
      end if;
    end if;
    if a.personagem_id is not null and p_acao = 'habilidade' and h.vigor > 0
       and (select vigor_atual from public.personagens where id = p.id) = 0 then
      perform public._cond(a, 'cansaco');
    end if;
  else raise exception 'Ação inválida.';
  end if;

  if a.personagem_id is not null then
    update public.participantes set vigor_atual = q.vigor_atual, vigor_max = q.vigor_max from public.personagens q
     where participantes.id = a.id and q.id = a.personagem_id;
  end if;
  if not v_livre and not v_contra then update public.combates set agiu = true where id = c.id; end if;
  if v_contra then v_msg := 'Contra-ataque! ' || v_msg; end if;
  perform public._log(c.id, v_msg);
  perform public._motor(false);
  return v_msg;
end $$;

create or replace function public.reagir(p_combate uuid, p_reacao text) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.combates; t public.participantes; x jsonb; v text;
begin
  select * into c from public.combates where id = p_combate and status = 'ativo' for update;
  if not found or c.pendente is null then raise exception 'Não há ataque esperando reação.'; end if;
  x := c.pendente;
  if x->>'tipo' = 'contra' then raise exception 'Não há ataque esperando reação.'; end if;
  select * into t from public.participantes where id = (x->>'alvo')::uuid;
  if not found or not (public.eh_mestre() or (t.personagem_id is not null and public.eh_dono(t.personagem_id))) then
    raise exception 'Esta reação não é sua.' using errcode = '42501'; end if;
  if p_reacao is null or p_reacao not in ('defender','esquivar') then raise exception 'Reação inválida.'; end if;
  if p_reacao = 'esquivar' and coalesce(public._efeitos(t)->'cond','{}') ? 'imobilizacao' then raise exception 'Imobilizado não pode desviar.'; end if;
  update public.combates set pendente = null where id = c.id;
  perform set_config('rpg.reacao', p_reacao, true);
  if (x->>'contra')::boolean then perform set_config('rpg.contra', '1', true); end if;
  if x ? 'monstro' then v := public.atacar_com_monstro((x->>'ator')::uuid, t.id, x->>'golpe')->>'mensagem';
  else v := public.agir((x->>'ator')::uuid, x->>'acao', t.id, x->>'hab', (x->>'item')::uuid); end if;
  perform set_config('rpg.reacao', '', true);
  perform set_config('rpg.contra', '', true);
  return v;
end $$;

create or replace function public.contra_atacar(p_combate uuid, p_sim boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.combates; a public.participantes; x jsonb; v text := '';
begin
  select * into c from public.combates where id = p_combate and status = 'ativo' for update;
  if not found or c.pendente->>'tipo' is distinct from 'contra' then raise exception 'Não há contra-ataque disponível.'; end if;
  x := c.pendente;
  select * into a from public.participantes where id = (x->>'ator')::uuid;
  if not found or not (public.eh_mestre() or public.eh_dono(a.personagem_id)) then
    raise exception 'Este contra-ataque não é seu.' using errcode = '42501'; end if;
  update public.combates set pendente = null where id = c.id;
  if p_sim then
    update public.combates set usos = usos || jsonb_build_object('contra:' || a.id, c.rodada) where id = c.id;
    perform set_config('rpg.contra', '1', true);
    v := public.agir(a.id, 'atacar', (x->>'alvo')::uuid);
    perform set_config('rpg.contra', '', true);
  end if;
  return v;
end $$;

-- O personagem com a esquiva do mestre entra na frente de um aliado (uma vez por rodada).
create or replace function public.intervir(p_combate uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.combates; h public.participantes; t public.participantes;
begin
  select * into c from public.combates where id = p_combate and status = 'ativo' for update;
  if not found or c.pendente is null or c.pendente->>'tipo' = 'contra' then raise exception 'Não há ataque para intervir.'; end if;
  select q.* into h from public.participantes q join public.esquiva_mestre z on z.personagem_id = q.personagem_id
   where q.combate_id = c.id and q.id <> (c.pendente->>'alvo')::uuid and q.id <> (c.pendente->>'ator')::uuid
     and public._pode_reagir(q) and not coalesce(public._efeitos(q)->'cond','{}') ? 'imobilizacao'
     and (public.eh_mestre() or public.eh_dono(q.personagem_id))
   order by q.nome limit 1;
  if h.id is null then raise exception 'Ninguém pode intervir agora.'; end if;
  if c.usos->>('intervir:' || h.id) = c.rodada::text then raise exception '% já interveio nesta rodada.', h.nome; end if;
  select * into t from public.participantes where id = (c.pendente->>'alvo')::uuid;
  update public.combates set usos = usos || jsonb_build_object('intervir:' || h.id, c.rodada),
    pendente = pendente || jsonb_build_object('alvo', h.id) where id = c.id;
  perform public._log(c.id, format('🛡 %s entra na frente de %s', h.nome, t.nome));
  return public.reagir(p_combate, 'esquivar');
end $$;

revoke execute on function public.definir_esquiva(uuid,boolean), public.contra_atacar(uuid,boolean), public.intervir(uuid) from public, anon;
grant execute on function public.definir_esquiva(uuid,boolean), public.contra_atacar(uuid,boolean), public.intervir(uuid) to authenticated;
commit;
