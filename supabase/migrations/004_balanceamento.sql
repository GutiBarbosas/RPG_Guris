-- Balanceamento. Execute UMA vez, depois da 003.
begin;

create or replace function public._recalcular() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.classes; b jsonb; a text; v int; m jsonb := '{}'; v_pv int; v_vg int;
begin
  if new.sistema <> 'd10' then return new; end if;
  if new.nivel is distinct from old.nivel and new.xp is not distinct from old.xp then
    new.nivel := least(greatest(new.nivel,1),10); new.xp := public._xp_nivel(new.nivel);
  else new.nivel := public._nivel_xp(new.xp); end if;
  select * into c from public.classes where id = new.classe_id;
  foreach a in array array['forca','destreza','constituicao','inteligencia','sabedoria','carisma'] loop
    v := least(18, 10 + public._j(new.distribuicao, a) + case when a = new.attr_classe then 2 else 0 end
         + case when a = new.attr_raca then 1 else 0 end + public._j(new.melhorias, a));
    m := m || jsonb_build_object(a, v);
  end loop;
  new.forca := m->>'forca'; new.destreza := m->>'destreza'; new.constituicao := m->>'constituicao';
  new.inteligencia := m->>'inteligencia'; new.sabedoria := m->>'sabedoria'; new.carisma := m->>'carisma';
  new.classe := c.nome; select nome into new.raca from public.racas where id = new.raca_id;
  b := public._bonus(new);
  v_pv := greatest(1, c.pv + public._mod(new.constituicao) * 2 + 2 * (new.nivel - 1) + public._j(b,'pv'));
  v_vg := c.vigor + new.nivel + greatest(public._mod(new.constituicao), public._mod(new.sabedoria), 0) + public._j(b,'vigor');
  -- Ganho de máximo (nível, equipamento) também entra no valor atual.
  if old.sistema = 'd10' then
    if v_pv > old.vida_max and new.vida_atual = old.vida_atual and old.vida_atual > 0 then new.vida_atual := new.vida_atual + v_pv - old.vida_max; end if;
    if v_vg > old.vigor_max and new.vigor_atual = old.vigor_atual then new.vigor_atual := new.vigor_atual + v_vg - old.vigor_max; end if;
  else new.vida_atual := v_pv; new.vigor_atual := v_vg; end if;
  new.vida_max := v_pv; new.vigor_max := v_vg;
  new.vida_atual := least(greatest(new.vida_atual,0), v_pv); new.vigor_atual := least(new.vigor_atual, v_vg);
  new.defesa := 7 + public._mod(new.destreza) + public._j(b,'def');
  new.iniciativa_bonus := public._mod(new.destreza) + public._j(b,'iniciativa');
  if new.vida_atual = 0 then new.efeitos := jsonb_set(new.efeitos || jsonb_build_object('cond', coalesce(new.efeitos->'cond','{}')), '{cond,inconsciencia}', '99');
  elsif (new.efeitos->'cond') ? 'inconsciencia' then new.efeitos := new.efeitos #- '{cond,inconsciencia}'; end if;
  return new;
end $$;

create or replace function public._bonus(p public.personagens) returns jsonb
language sql stable security definer set search_path = '' as $$
  with chaves(k) as (select unnest(array['pv','vigor','def','acerto','dano','reducao','iniciativa','cura'])),
  anulada as (select (p.efeitos->'cond') ?| array['kairouseki','submerso'] as sim)
  select jsonb_object_agg(k,
    coalesce((select sum(public._j(h.efeito, k)) from public._habilidades(p) h, anulada
               where h.efeito->>'tipo' = 'passivo' and not (coalesce(anulada.sim,false) and h.origem = 'fruta')), 0)
    + coalesce((select max(public._j(e.bonus, k)) from public.itens i join public.equipamentos e on e.id = i.equipamento_id
                 where i.personagem_id = p.id and i.equipado and i.quantidade > 0), 0))
  from chaves
$$;

create or replace function public._cond(r public.participantes, p_cond text, p_turnos int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare e jsonb := public._efeitos(r); c public.condicoes;
begin
  select * into c from public.condicoes where id = p_cond; if not found then return; end if;
  if p_cond = 'atordoamento' then
    if coalesce(e->'buff','{}') ? 'imune' then return; end if;
    e := e || jsonb_build_object('buff', coalesce(e->'buff','{}') || '{"imune":{"turnos":2}}'::jsonb);
  end if;
  e := e || jsonb_build_object('cond', coalesce(e->'cond','{}') || jsonb_build_object(p_cond, coalesce(p_turnos, c.duracao, 99)));
  perform public._gravar_efeitos(r, e);
end $$;

create or replace function public.agir(p_ator uuid, p_acao text, p_alvo uuid default null, p_habilidade text default null, p_item uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  a public.participantes; t public.participantes; c public.combates; p public.personagens; m public.monstros;
  h public.habilidades; eq public.equipamentos; it public.itens; fx jsonb := '{}'; e jsonb; d int; v_attr int := 0; v_prof int := 0;
  v_bonus int; v_def int; v_base int; v_dano int; v_msg text; v_fogo boolean := false; v_haki boolean; v_red int; v_dc int; v_res int; v_livre boolean := false; v_turnos int;
begin
  select * into a from public.participantes where id = p_ator;
  if not found or not public._pode_agir(a) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into c from public.combates where id = a.combate_id and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  if c.vez is distinct from a.id then raise exception 'Não é a vez de %.', a.nome; end if;
  if c.agiu and p_acao <> 'habilidade' then raise exception 'A ação deste turno já foi usada.'; end if;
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
      v_def := public._def(t) - public._j(fx,'ignora_def');
      d := public._d10();
      perform public._registrar(a.nome, d, v_bonus, format('Ataque contra %s', t.nome));
      if d = 1 or (d <> 10 and d + v_bonus < v_def) then
        v_msg := format('%s ataca %s%s: %s', a.nome, t.nome, coalesce(' com ' || h.nome, ''),
                        case when d = 1 then 'FALHA CRÍTICA (-2 DEF até o próximo turno)' else 'errou' end);
        if d = 1 then
          e := e || jsonb_build_object('buff', coalesce(e->'buff','{}') || '{"abertura":{"def":-2,"turnos":1}}'::jsonb);
          perform public._gravar_efeitos(a, e);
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
        v_dano := greatest(1, v_dano - v_red);
        perform public._vida(t, -v_dano);
        if fx ? 'condicao' and exists (select 1 from public.participantes where id = t.id and vida_atual > 0) then
          v_dc := 8 + v_attr + coalesce(p.nivel,0) / 3; v_res := public._d10()
            + case when t.personagem_id is null then coalesce((select resistencia from public.monstros where id = t.monstro_id),0)
              else (select public._mod(q.constituicao) from public.personagens q where q.id = t.personagem_id) end;
          if fx->>'condicao' <> 'atordoamento' or v_res < v_dc then
            perform public._cond(t, fx->>'condicao', (fx->>'turnos')::int); end if;
        end if;
        v_msg := format('%s ataca %s%s: %s%s de dano', a.nome, t.nome, coalesce(' com ' || h.nome, ''),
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
  if not v_livre then update public.combates set agiu = true where id = c.id; end if;
  perform public._log(c.id, v_msg);
  perform public._motor(false);
  return v_msg;
end $$;

create or replace function public._fim_combate() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'encerrado' and old.status = 'ativo' then
    update public.personagens q set efeitos = '{}', vigor_atual = least(q.vigor_max, q.vigor_atual + (q.vigor_max + 1) / 2)
      where q.sistema = 'd10' and exists (select 1 from public.participantes x where x.combate_id = new.id and x.personagem_id = q.id);
  end if;
  return null;
end $$;

update public.classes set pericias = pericias || 'armas_fogo'::text where id = 'navegador' and not 'armas_fogo' = any(pericias);
update public.classes set pericias = pericias || 'espadas'::text where id = 'musico' and not 'espadas' = any(pericias);
insert into public.proficiencias select q.id, case q.classe_id when 'navegador' then 'armas_fogo' else 'espadas' end, 2
  from public.personagens q where q.sistema = 'd10' and q.classe_id in ('navegador','musico') on conflict do nothing;
update public.habilidades set efeito = efeito || '{"bonus_dano":1}' where id = 'gomu_3';
update public.habilidades set efeito = efeito || '{"pv":3}', descricao = 'Respira sob a água e nada com rapidez (se não tiver fruta). +3 de vida.' where id = 'raca_homem_peixe';
update public.habilidades set descricao = 'Dano da arma +2.' where id = 'tecnica_1';
update public.habilidades set descricao = 'Dano da arma +4.' where id = 'tecnica_2';
update public.personagens set versao = versao where sistema = 'd10';

commit;
