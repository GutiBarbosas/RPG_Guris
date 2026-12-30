-- Ficha viva: alcunha, recompensa com histórico, bônus do mestre com motivo e dado da ficha.
-- Execute inteiro no SQL Editor, DEPOIS da 003 e da 004. Pode rodar mais de uma vez.
-- Não apaga fichas nem dados.
begin;

alter table public.personagens
  add column if not exists alcunha text not null default '' check (char_length(alcunha) <= 60),
  add column if not exists recompensa bigint not null default 0 check (recompensa between 0 and 100000000000);
-- Sem linha em permissoes_campos: só o mestre altera os dois campos.

create table if not exists public.recompensas (
  id bigint generated always as identity primary key,
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  valor bigint not null, total bigint not null,
  motivo text not null check (char_length(motivo) between 1 and 200),
  criado_em timestamptz not null default now());

create table if not exists public.bonus_mestre (
  id bigint generated always as identity primary key,
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  chave text not null check (chave in ('forca','destreza','constituicao','inteligencia','sabedoria','carisma','pv','vigor','def','iniciativa')),
  valor int not null check (valor between -10 and 10 and valor <> 0),
  motivo text not null check (char_length(motivo) between 1 and 200),
  criado_em timestamptz not null default now());

revoke all on public.recompensas, public.bonus_mestre from public, anon, authenticated;
grant select on public.recompensas to authenticated;
grant select, insert, delete on public.bonus_mestre to authenticated;
alter table public.recompensas enable row level security;
alter table public.bonus_mestre enable row level security;
drop policy if exists ver on public.recompensas;
create policy ver on public.recompensas for select to authenticated using (public.eh_mestre() or public.eh_dono(personagem_id));
drop policy if exists ver on public.bonus_mestre;
create policy ver on public.bonus_mestre for select to authenticated using (public.eh_mestre() or public.eh_dono(personagem_id));
drop policy if exists mestre on public.bonus_mestre;
create policy mestre on public.bonus_mestre for all to authenticated using (public.eh_mestre()) with check (public.eh_mestre());

-- As duas funções abaixo são as da 004, acrescidas dos bônus do mestre.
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
         + case when a = new.attr_raca then 1 else 0 end + public._j(new.melhorias, a)
         + coalesce((select sum(valor) from public.bonus_mestre where personagem_id = new.id and chave = a), 0)::int);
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
                 where i.personagem_id = p.id and i.equipado and i.quantidade > 0), 0)
    + coalesce((select sum(valor) from public.bonus_mestre where personagem_id = p.id and chave = k), 0))
  from chaves
$$;

create or replace function public._apos_bonus() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public._tocar(case when tg_op = 'DELETE' then old.personagem_id else new.personagem_id end);
  return null;
end $$;
drop trigger if exists z_recalcular on public.bonus_mestre;
create trigger z_recalcular after insert or delete on public.bonus_mestre for each row execute function public._apos_bonus();

create or replace function public.mudar_recompensa(p_id uuid, p_valor bigint, p_motivo text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_antes bigint; v_total bigint;
begin
  perform public.exigir_mestre();
  if p_valor is null or p_valor = 0 then raise exception 'Informe o valor.'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo.'; end if;
  select recompensa into v_antes from public.personagens where id = p_id for update;
  if not found then raise exception 'Ficha não encontrada.'; end if;
  v_total := greatest(0, v_antes + p_valor);
  update public.personagens set recompensa = v_total where id = p_id;
  insert into public.recompensas (personagem_id, valor, total, motivo) values (p_id, v_total - v_antes, v_total, btrim(p_motivo));
  return v_total;
end $$;

-- D10 da ficha: sem dificuldade, sucesso ou falha. Quem decide é o mestre.
create or replace function public.rolar_ficha(p_id uuid, p_alvo text) returns public.rolagens
language plpgsql security definer set search_path = '' as $$
declare p public.personagens; s public.pericias; v_attr text := p_alvo; v_prof int := 0; v_pen int := 0;
begin
  p := public._exigir_dono(p_id); perform public._exigir_d10(p);
  select * into s from public.pericias where id = p_alvo;
  if found then
    v_attr := s.atributo;
    select coalesce(max(grau),0) into v_prof from public.proficiencias where personagem_id = p_id and pericia_id = p_alvo;
  elsif p_alvo not in ('forca','destreza','constituicao','inteligencia','sabedoria','carisma') then raise exception 'Teste inválido.';
  end if;
  if (p.efeitos->'cond') ? 'cansaco' then v_pen := -2; end if;
  if (p.efeitos->'cond') ? 'envenenamento' then v_pen := v_pen - 1; end if;
  return public._registrar(p.nome, public._d10(), public._mod((to_jsonb(p)->>v_attr)::int) + v_prof + v_pen,
    coalesce(s.nome, case v_attr when 'forca' then 'Força' when 'constituicao' then 'Constituição'
      when 'inteligencia' then 'Inteligência' else initcap(v_attr) end));
end $$;

revoke execute on function public._apos_bonus() from public, anon, authenticated;
revoke execute on function public.mudar_recompensa(uuid, bigint, text), public.rolar_ficha(uuid, text) from public, anon;
grant execute on function public.mudar_recompensa(uuid, bigint, text), public.rolar_ficha(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
select to_regclass('public.bonus_mestre') is not null as ficha_viva_ok;
