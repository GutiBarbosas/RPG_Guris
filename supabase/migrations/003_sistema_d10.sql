-- =====================================================================
-- RPG Online - migração 003: sistema de regras D10 (One Piece, homebrew)
-- Execute UMA vez, inteiro, no SQL Editor, depois da 002 e antes de publicar o site.
-- Só ACRESCENTA tabelas, colunas e funções. Nenhum dado é apagado. As fichas
-- existentes continuam em "modo livre" até serem montadas no sistema.
-- =====================================================================
begin;

-- ---------- CATÁLOGOS (todos ativos leem; só o mestre escreve) -------
create table public.classes (
  id text primary key, nome text not null, descricao text not null, atributos text[] not null,
  pv int not null, vigor int not null, pericias text[] not null, vantagens text not null, limitacoes text not null);
create table public.racas (
  id text primary key, nome text not null, descricao text not null, atributos text[] not null,
  limitacoes text not null default '');
create table public.pericias (id text primary key, nome text not null, grupo text not null, atributo text not null);
create table public.frutas (
  id text primary key default gen_random_uuid()::text, nome text not null check (char_length(btrim(nome)) between 1 and 80),
  categoria text not null check (categoria in ('paramecia','zoan','logia')), descricao text not null default '',
  limitacoes text not null default '', requisitos text not null default '');
create table public.haki_tipos (id text primary key, nome text not null, descricao text not null, nivel_minimo int not null);
-- Habilidades de classe, raça, especialização, fruta, Haki e técnicas gerais.
-- "nivel": nível do personagem (ou nível de domínio, no caso do Haki).
create table public.habilidades (
  id text primary key default gen_random_uuid()::text,
  origem text not null check (origem in ('classe','especializacao','raca','fruta','haki','tecnica')),
  dono text not null default '', nivel int not null default 1 check (nivel between 1 and 10),
  nome text not null check (char_length(btrim(nome)) between 1 and 80), descricao text not null default '',
  vigor int not null default 0 check (vigor between 0 and 20),
  efeito jsonb not null default '{"tipo":"passivo"}'
    check (efeito->>'tipo' in ('passivo','ataque','cura','efeito','narrativo')));
create table public.condicoes (
  id text primary key, nome text not null, descricao text not null, duracao int, efeito jsonb not null default '{}');
create table public.equipamentos (
  id text primary key default gen_random_uuid()::text, nome text not null check (char_length(btrim(nome)) between 1 and 80),
  categoria text not null, raridade text not null default 'comum' check (raridade in ('comum','incomum','raro','lendario')),
  espaco text not null check (espaco in ('arma','armadura','anel','colar','acessorio','consumivel','outro')),
  dano int not null default 0 check (dano in (0,3,5,7)), atributo text not null default 'forca' check (atributo in ('forca','destreza')),
  pericia text references public.pericias(id), fogo boolean not null default false,
  bonus jsonb not null default '{}', requisitos jsonb not null default '{}',
  efeitos text not null default '', limitacoes text not null default '');
-- Bônus de equipamento é limitado: nada acima de +1 de ataque/defesa ou +2 de dano.
alter table public.equipamentos add constraint bonus_limitado check (
  coalesce((bonus->>'acerto')::int,0) <= 1 and coalesce((bonus->>'dano')::int,0) <= 2
  and coalesce((bonus->>'def')::int,0) <= case when espaco='armadura' then 3 else 1 end
  and coalesce((bonus->>'pv')::int,0) <= 4 and coalesce((bonus->>'vigor')::int,0) <= 2);

-- ---------- PERSONAGEM ------------------------------------------------
alter table public.personagens
  add column sistema text not null default 'livre' check (sistema in ('livre','d10')),
  add column classe_id text references public.classes(id),
  add column raca_id text references public.racas(id),
  add column attr_classe text, add column attr_raca text,
  add column distribuicao jsonb not null default '{}',
  add column melhorias jsonb not null default '{}',
  add column especializacao_id text references public.habilidades(id) on delete set null,
  add column fruta_id text references public.frutas(id),
  add column vigor_atual int not null default 0 check (vigor_atual >= 0),
  add column vigor_max int not null default 0 check (vigor_max >= 0),
  add column iniciativa_bonus int not null default 0,
  add column efeitos jsonb not null default '{}',
  add column objetivos text not null default '' check (char_length(objetivos) <= 10000),
  add column sonhos text not null default '' check (char_length(sonhos) <= 10000),
  add column caracteristicas text not null default '' check (char_length(caracteristicas) <= 10000),
  add column antes_d10 jsonb;
insert into public.permissoes_campos (campo, jogador_edita) values ('objetivos',true),('sonhos',true),('caracteristicas',true);

create table public.proficiencias (
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  pericia_id text not null references public.pericias(id),
  grau int not null check (grau in (2,4)), primary key (personagem_id, pericia_id));
create table public.haki_personagem (
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  haki_id text not null references public.haki_tipos(id),
  nivel int not null check (nivel between 1 and 3), primary key (personagem_id, haki_id));
create table public.progressao (
  id bigint generated always as identity primary key,
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  tipo text not null check (tipo in ('pericia','atributo','especializacao','expertise')),
  valor text not null, criado_em timestamptz not null default now());
create table public.transacoes (
  id bigint generated always as identity primary key,
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  valor numeric(14,2) not null, saldo numeric(14,2) not null, criado_em timestamptz not null default now());

alter table public.itens add column equipamento_id text references public.equipamentos(id) on delete set null;
alter table public.monstros
  add column bonus_ataque int not null default 4 check (bonus_ataque between -5 and 15),
  add column dano_base int not null default 5 check (dano_base between 0 and 30),
  add column resistencia int not null default 1 check (resistencia between -5 and 15);
alter table public.participantes
  add column efeitos jsonb not null default '{}',
  add column vigor_atual int, add column vigor_max int;
alter table public.combates
  add column rodada int not null default 0, add column vez uuid, add column agiu boolean not null default false;
alter table public.rolagens add column descricao text not null default '';

-- ---------- CÁLCULOS --------------------------------------------------
create function public._mod(v int) returns int language sql immutable set search_path = '' as $$
  select floor((v - 10) / 2.0)::int $$;
create function public._nivel_xp(p_xp int) returns int language sql immutable set search_path = '' as $$
  select count(*)::int from unnest(array[0,100,250,450,700,1000,1350,1750,2200,2700]) m where p_xp >= m $$;
create function public._xp_nivel(p_n int) returns int language sql immutable set search_path = '' as $$
  select (array[0,100,250,450,700,1000,1350,1750,2200,2700])[least(greatest(p_n,1),10)] $$;
create function public._j(p jsonb, k text) returns int language sql immutable set search_path = '' as $$
  select coalesce((p->>k)::int, 0) $$;

-- Habilidades que o personagem tem agora (derivadas: nada para conceder à mão).
create function public._habilidades(p public.personagens) returns setof public.habilidades
language sql stable security definer set search_path = '' as $$
  select h.* from public.habilidades h
   where (h.origem = 'classe' and h.dono = p.classe_id and h.nivel <= p.nivel)
      or (h.origem = 'raca' and h.dono = p.raca_id and h.nivel <= p.nivel)
      or (h.origem = 'fruta' and h.dono = p.fruta_id and h.nivel <= p.nivel)
      or (h.origem = 'especializacao' and h.id = p.especializacao_id and p.nivel >= 5)
      or (h.origem = 'tecnica' and h.nivel <= p.nivel)
      or (h.origem = 'haki' and exists (select 1 from public.haki_personagem k
            where k.personagem_id = p.id and k.haki_id = h.dono and k.nivel >= h.nivel))
$$;

-- Passivas somam; equipamentos NÃO somam entre si (vale o maior bônus de cada tipo).
create function public._bonus(p public.personagens) returns jsonb
language sql stable security definer set search_path = '' as $$
  with chaves(k) as (select unnest(array['pv','vigor','def','acerto','dano','reducao','iniciativa','cura'])),
  anulada as (select (p.efeitos->'cond') ? 'kairouseki' as sim)
  select jsonb_object_agg(k,
    coalesce((select sum(public._j(h.efeito, k)) from public._habilidades(p) h, anulada
               where h.efeito->>'tipo' = 'passivo' and not (coalesce(anulada.sim,false) and h.origem = 'fruta')), 0)
    + coalesce((select max(public._j(e.bonus, k)) from public.itens i join public.equipamentos e on e.id = i.equipamento_id
                 where i.personagem_id = p.id and i.equipado and i.quantidade > 0), 0))
  from chaves
$$;

create function public._recalcular() returns trigger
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
  new.defesa := 8 + public._mod(new.destreza) + public._j(b,'def');
  new.iniciativa_bonus := public._mod(new.destreza) + public._j(b,'iniciativa');
  if new.vida_atual = 0 then new.efeitos := jsonb_set(new.efeitos || jsonb_build_object('cond', coalesce(new.efeitos->'cond','{}')), '{cond,inconsciencia}', '99');
  elsif (new.efeitos->'cond') ? 'inconsciencia' then new.efeitos := new.efeitos #- '{cond,inconsciencia}'; end if;
  return new;
end $$;
create trigger c_recalcular before update on public.personagens
  for each row execute function public._recalcular();

-- Igual à função original, com uma única diferença: as funções do motor de regras
-- (que já validam quem chama) podem gravar campos que o jogador não edita à mão.
create or replace function public.proteger_ficha() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; v_old jsonb := to_jsonb(old); v_new jsonb := to_jsonb(new);
begin
  if new.id <> old.id or new.dono_id <> old.dono_id then
    raise exception 'O vínculo da ficha não pode ser alterado.';
  end if;
  if auth.uid() is not null and not public.eh_mestre() and coalesce(current_setting('rpg.motor', true),'') <> '1' then
    for k in select jsonb_object_keys(v_new) loop
      if k <> 'versao' and v_new->k is distinct from v_old->k
         and not public.pode_editar(case when k = 'imagem_id' then 'imagem' else k end) then
        raise exception 'Sem permissão para alterar o campo "%".', k using errcode = '42501';
      end if;
    end loop;
    if new.imagem_id is distinct from old.imagem_id and new.imagem_id is not null
       and not exists (select 1 from public.imagens i where i.id = new.imagem_id and i.dono_id = auth.uid()) then
      raise exception 'Imagem inválida.' using errcode = '42501';
    end if;
  end if;
  if new.vida_atual > new.vida_max then
    if new.vida_atual is distinct from old.vida_atual and new.vida_max = old.vida_max then
      raise exception 'A vida atual não pode passar da máxima.';
    end if;
    new.vida_atual := new.vida_max;
  end if;
  return new;
end $$;

create function public._motor(p_liga boolean) returns void language sql set search_path = '' as $$
  select set_config('rpg.motor', case when p_liga then '1' else '' end, true) $$;
create function public._tocar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin update public.personagens set versao = versao where id = p_id; end $$;

create function public._dinheiro() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.dinheiro <> old.dinheiro then
    insert into public.transacoes (personagem_id, valor, saldo) values (new.id, new.dinheiro - old.dinheiro, new.dinheiro);
  end if;
  return null;
end $$;
create trigger d_dinheiro after update on public.personagens for each row execute function public._dinheiro();

-- ---------- EQUIPAMENTOS: só o mestre concede; limites por espaço -----
create function public._validar_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare e public.equipamentos; p public.personagens; r record; v_qtd int; v_max int;
begin
  if auth.uid() is not null and not public.eh_mestre() and coalesce(current_setting('rpg.motor', true),'') <> '1' then
    if (tg_op = 'INSERT' and new.equipamento_id is not null)
       or (tg_op = 'UPDATE' and new.equipamento_id is distinct from old.equipamento_id)
       or (tg_op = 'UPDATE' and old.equipamento_id is not null and new.quantidade > old.quantidade) then
      raise exception 'Só o mestre concede equipamentos do catálogo.' using errcode = '42501';
    end if;
  end if;
  if new.equipamento_id is null or not new.equipado or (tg_op = 'UPDATE' and old.equipado) then return new; end if;
  select * into e from public.equipamentos where id = new.equipamento_id;
  if e.espaco in ('consumivel','outro') then return new; end if;
  select * into p from public.personagens where id = new.personagem_id for update;
  if p.sistema = 'd10' then
    for r in select key, value::int as min from jsonb_each_text(e.requisitos) loop
      if coalesce((to_jsonb(p)->>r.key)::int, 0) < r.min then raise exception 'Requisito não atendido: % %.', r.key, r.min; end if;
    end loop;
  end if;
  v_max := case e.espaco when 'arma' then 2 when 'anel' then 2 else 1 end;
  select count(*) into v_qtd from public.itens i join public.equipamentos x on x.id = i.equipamento_id
    where i.personagem_id = new.personagem_id and i.equipado and x.espaco = e.espaco and i.id <> new.id;
  if v_qtd >= v_max then raise exception 'Limite de % equipamento(s) do tipo "%" já atingido.', v_max, e.espaco; end if;
  return new;
end $$;
create trigger a_validar before insert or update on public.itens for each row execute function public._validar_item();
create function public._apos_item() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public._tocar(coalesce(new.personagem_id, old.personagem_id)); return null; end $$;
create trigger z_recalcular after insert or update or delete on public.itens for each row execute function public._apos_item();

-- ---------- CRIAÇÃO, EVOLUÇÃO E PODERES -------------------------------
create function public._exigir_dono(p_id uuid) returns public.personagens
language plpgsql security definer set search_path = '' as $$
declare p public.personagens;
begin
  select * into p from public.personagens where id = p_id for update;
  if not found or not (public.eh_mestre() or public.eh_dono(p_id)) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return p;
end $$;
create function public._exigir_d10(p public.personagens) returns void language plpgsql set search_path = '' as $$
begin if p.sistema is distinct from 'd10' then raise exception 'Monte o personagem no sistema D10 primeiro.'; end if; end $$;

create function public.montar_personagem(p_id uuid, p_classe text, p_raca text, p_attr_classe text, p_attr_raca text, p_distribuicao jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.personagens; c public.classes; r public.racas; k text; v int; total int := 0;
begin
  p := public._exigir_dono(p_id);
  if not public.eh_mestre() and (p.sistema = 'd10' or p.nivel > 1 or p.xp > 0
      or (p.forca,p.destreza,p.constituicao,p.inteligencia,p.sabedoria,p.carisma) <> (10,10,10,10,10,10)) then
    raise exception 'Esta ficha já foi montada ou evoluída. Só o mestre pode refazer.' using errcode = '42501';
  end if;
  select * into c from public.classes where id = p_classe; if not found then raise exception 'Classe inválida.'; end if;
  select * into r from public.racas where id = p_raca; if not found then raise exception 'Raça inválida.'; end if;
  if p_attr_classe is null or not p_attr_classe = any(c.atributos) then raise exception 'Atributo de classe inválido.'; end if;
  if p_attr_raca is null or not p_attr_raca = any(r.atributos) then raise exception 'Atributo de raça inválido.'; end if;
  for k in select jsonb_object_keys(p_distribuicao) loop
    if not k = any(array['forca','destreza','constituicao','inteligencia','sabedoria','carisma']) then raise exception 'Atributo inválido.'; end if;
  end loop;
  foreach k in array array['forca','destreza','constituicao','inteligencia','sabedoria','carisma'] loop
    v := public._j(p_distribuicao, k);
    if v < 0 or v > 4 then raise exception 'Nenhum atributo passa de 14 na distribuição.'; end if;
    if 10 + v + (k = p_attr_classe)::int * 2 + (k = p_attr_raca)::int > 16 then raise exception 'Limite inicial de 16 excedido.'; end if;
    total := total + v;
  end loop;
  if total <> 8 then raise exception 'Distribua exatamente 8 pontos (usados: %).', total; end if;
  delete from public.proficiencias where personagem_id = p_id;
  delete from public.progressao where personagem_id = p_id;
  insert into public.proficiencias select p_id, x, 2 from unnest(c.pericias) x;
  perform public._motor(true);
  update public.personagens set
    antes_d10 = coalesce(antes_d10, to_jsonb(p) - 'antes_d10'), sistema = 'd10', classe_id = p_classe, raca_id = p_raca,
    attr_classe = p_attr_classe, attr_raca = p_attr_raca, distribuicao = p_distribuicao, melhorias = '{}',
    especializacao_id = null, efeitos = '{}', xp = greatest(xp, public._xp_nivel(nivel)) where id = p_id;
  -- segunda passada: já em modo d10, enche vida e vigor
  update public.personagens set vida_atual = vida_max, vigor_atual = vigor_max where id = p_id;
  perform public._motor(false);
end $$;

-- Escolhas pendentes: nível 2 perícia; 4 e 8 +2 pontos; 5 especialização; 9 expertise.
create function public.pendencias(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.personagens;
begin
  p := public._exigir_dono(p_id);
  return jsonb_build_object(
    'pericia', greatest(0, (p.nivel >= 2)::int - (select count(*) from public.progressao where personagem_id = p_id and tipo = 'pericia')),
    'atributo', greatest(0, 2 * ((p.nivel >= 4)::int + (p.nivel >= 8)::int) - (select count(*) from public.progressao where personagem_id = p_id and tipo = 'atributo')),
    'especializacao', (p.nivel >= 5 and p.especializacao_id is null)::int,
    'expertise', greatest(0, (p.nivel >= 9)::int - (select count(*) from public.progressao where personagem_id = p_id and tipo = 'expertise')));
end $$;

create function public.evoluir(p_id uuid, p_tipo text, p_valor text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.personagens;
begin
  p := public._exigir_dono(p_id); perform public._exigir_d10(p);
  if coalesce((public.pendencias(p_id)->>p_tipo)::int, 0) < 1 then raise exception 'Nenhuma escolha desse tipo disponível.'; end if;
  insert into public.progressao (personagem_id, tipo, valor) values (p_id, p_tipo, p_valor);
  perform public._motor(true);
  if p_tipo = 'pericia' then
    insert into public.proficiencias values (p_id, p_valor, 2) on conflict do nothing;
    if not found then raise exception 'Você já é treinado nessa perícia.'; end if;
  elsif p_tipo = 'expertise' then
    update public.proficiencias set grau = 4 where personagem_id = p_id and pericia_id = p_valor and grau = 2;
    if not found then raise exception 'A especialização exige uma perícia já treinada.'; end if;
  elsif p_tipo = 'atributo' then
    if coalesce((to_jsonb(p)->>p_valor)::int, 99) >= 18 or p_valor not in ('forca','destreza','constituicao','inteligencia','sabedoria','carisma') then
      raise exception 'Atributo inválido ou já no máximo (18).'; end if;
    update public.personagens set melhorias = melhorias || jsonb_build_object(p_valor, public._j(melhorias, p_valor) + 1) where id = p_id;
  elsif p_tipo = 'especializacao' then
    if not exists (select 1 from public.habilidades where id = p_valor and origem = 'especializacao' and dono = p.classe_id) then
      raise exception 'Especialização inválida para a classe.'; end if;
    update public.personagens set especializacao_id = p_valor where id = p_id;
  end if;
  perform public._tocar(p_id); perform public._motor(false);
end $$;

create function public.conceder_xp(p_id uuid, p_xp int) returns int
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  perform public.exigir_mestre();
  if p_xp is null or abs(p_xp) > 100000 then raise exception 'XP inválido.'; end if;
  update public.personagens set xp = greatest(0, xp + p_xp) where id = p_id returning nivel into v;
  if v is null then raise exception 'Personagem não encontrado.'; end if;
  return v;
end $$;

create function public.definir_fruta(p_id uuid, p_fruta text, p_substituir boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.personagens;
begin
  perform public.exigir_mestre(); p := public._exigir_dono(p_id); perform public._exigir_d10(p);
  if p.fruta_id is not null and p_fruta is not null and p.fruta_id <> p_fruta and not p_substituir then
    raise exception 'O personagem já tem uma Akuma no Mi. Confirme a substituição.'; end if;
  update public.personagens set fruta_id = p_fruta where id = p_id;
end $$;

create function public.definir_haki(p_id uuid, p_haki text, p_nivel int, p_forcar boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.personagens; t public.haki_tipos;
begin
  perform public.exigir_mestre(); p := public._exigir_dono(p_id); perform public._exigir_d10(p);
  select * into t from public.haki_tipos where id = p_haki; if not found then raise exception 'Haki inválido.'; end if;
  if coalesce(p_nivel,0) = 0 then delete from public.haki_personagem where personagem_id = p_id and haki_id = p_haki;
  else
    if not p_forcar and p.nivel < t.nivel_minimo + 2 * (p_nivel - 1) then
      raise exception '% nível % exige personagem de nível %.', t.nome, p_nivel, t.nivel_minimo + 2 * (p_nivel - 1); end if;
    insert into public.haki_personagem values (p_id, p_haki, p_nivel)
      on conflict (personagem_id, haki_id) do update set nivel = excluded.nivel;
  end if;
  perform public._tocar(p_id);
end $$;

create function public.definir_proficiencia(p_id uuid, p_pericia text, p_grau int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_mestre();
  if coalesce(p_grau,0) = 0 then delete from public.proficiencias where personagem_id = p_id and pericia_id = p_pericia;
  else insert into public.proficiencias values (p_id, p_pericia, p_grau)
       on conflict (personagem_id, pericia_id) do update set grau = excluded.grau; end if;
end $$;

create function public.descansar(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_mestre();
  update public.personagens set vida_atual = vida_max, vigor_atual = vigor_max, efeitos = '{}' where id = p_id;
end $$;

create function public.habilidades_de(p_id uuid) returns setof public.habilidades
language plpgsql security definer set search_path = '' as $$
declare p public.personagens;
begin
  p := public._exigir_dono(p_id);
  return query select * from public._habilidades(p) order by origem, nivel, nome;
end $$;

-- ---------- TESTES DE PERÍCIA / ATRIBUTO ------------------------------
create function public._registrar(p_nome text, p_d int, p_mod int, p_desc text, p_priv boolean default false) returns public.rolagens
language plpgsql security definer set search_path = '' as $$
declare r public.rolagens;
begin
  insert into public.rolagens (autor_id, autor_nome, dado, modificador, resultados, total, privada, descricao)
  values (auth.uid(), p_nome, 10, p_mod, array[p_d], p_d + p_mod, p_priv, p_desc) returning * into r;
  return r;
end $$;
create function public._d10() returns int language sql volatile set search_path = '' as $$ select 1 + floor(random()*10)::int $$;

create function public.testar(p_id uuid, p_alvo text, p_dificuldade int default 11) returns public.rolagens
language plpgsql security definer set search_path = '' as $$
declare p public.personagens; s public.pericias; v_attr text := p_alvo; v_mod int; v_prof int := 0; d int; v_res text; v_pen int := 0;
begin
  p := public._exigir_dono(p_id); perform public._exigir_d10(p);
  if p_dificuldade not in (6,8,11,14,17,20) then raise exception 'Dificuldade inválida.'; end if;
  select * into s from public.pericias where id = p_alvo;
  if found then
    v_attr := s.atributo;
    select coalesce(max(grau),0) into v_prof from public.proficiencias where personagem_id = p_id and pericia_id = p_alvo;
  elsif p_alvo not in ('forca','destreza','constituicao','inteligencia','sabedoria','carisma') then raise exception 'Teste inválido.';
  end if;
  if (p.efeitos->'cond') ? 'cansaco' then v_pen := -2; end if;
  if (p.efeitos->'cond') ? 'envenenamento' then v_pen := v_pen - 1; end if;
  v_mod := public._mod((to_jsonb(p)->>v_attr)::int) + v_prof + v_pen; d := public._d10();
  v_res := case when d = 10 then 'SUCESSO CRÍTICO' when d = 1 then 'FALHA CRÍTICA'
                when d + v_mod >= p_dificuldade then 'sucesso' else 'falha' end;
  return public._registrar(p.nome, d, v_mod, format('%s (dif. %s): %s', coalesce(s.nome, v_attr), p_dificuldade, v_res));
end $$;

-- ---------- COMBATE ---------------------------------------------------
create function public._efeitos(r public.participantes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(case when r.personagem_id is null then r.efeitos
    else (select efeitos from public.personagens where id = r.personagem_id) end, '{}') $$;
create function public._gravar_efeitos(r public.participantes, p_e jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_txt text;
begin
  select coalesce(string_agg(c.nome, ', ' order by c.nome), '') into v_txt
    from jsonb_object_keys(coalesce(p_e->'cond','{}')) k join public.condicoes c on c.id = k;
  if r.personagem_id is not null then update public.personagens set efeitos = p_e where id = r.personagem_id; end if;
  -- Só mexe no texto livre de condições quando há (ou havia) condição do sistema.
  update public.participantes set efeitos = p_e,
    condicoes = case when coalesce(p_e->'cond','{}') <> '{}' or coalesce(efeitos->'cond','{}') <> '{}' then v_txt else condicoes end
   where id = r.id;
end $$;
create function public._cond(r public.participantes, p_cond text, p_turnos int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare e jsonb := public._efeitos(r); c public.condicoes;
begin
  select * into c from public.condicoes where id = p_cond; if not found then return; end if;
  e := e || jsonb_build_object('cond', coalesce(e->'cond','{}') || jsonb_build_object(p_cond, coalesce(p_turnos, c.duracao, 99)));
  perform public._gravar_efeitos(r, e);
end $$;
-- Soma de um bônus: passivas/equipamentos (só personagem), efeitos temporários e condições.
create function public._valor(r public.participantes, k text) returns int
language plpgsql stable security definer set search_path = '' as $$
declare p public.personagens; e jsonb := public._efeitos(r); v int := 0;
begin
  if r.personagem_id is not null then
    select * into p from public.personagens where id = r.personagem_id;
    if p.sistema = 'd10' then v := public._j(public._bonus(p), k); end if;
  end if;
  v := v + coalesce((select sum(public._j(b.value, k)) from jsonb_each(coalesce(e->'buff','{}')) b), 0);
  v := v + coalesce((select sum(public._j(c.efeito, k)) from public.condicoes c where coalesce(e->'cond','{}') ? c.id), 0);
  return v;
end $$;
create function public._def(r public.participantes) returns int
language plpgsql stable security definer set search_path = '' as $$
declare v int; v_extra int := 0; e jsonb := public._efeitos(r);
begin
  if r.personagem_id is not null then
    select defesa into v from public.personagens where id = r.personagem_id;  -- já inclui passivas e equipamentos
  else select defesa into v from public.monstros where id = r.monstro_id; end if;
  v_extra := coalesce((select sum(public._j(b.value,'def')) from jsonb_each(coalesce(e->'buff','{}')) b), 0)
           + coalesce((select sum(public._j(c.efeito,'def')) from public.condicoes c where coalesce(e->'cond','{}') ? c.id), 0);
  return coalesce(v, 8) + v_extra;
end $$;
create function public._log(p_combate uuid, p_texto text) returns void
language sql security definer set search_path = '' as $$
  insert into public.eventos_combate (combate_id, texto) values (p_combate, left(p_texto, 1200)) $$;
create function public._vida(r public.participantes, p_delta int) returns void
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if r.personagem_id is not null then
    update public.personagens set vida_atual = greatest(0, least(vida_max, vida_atual + p_delta)) where id = r.personagem_id;
  else
    update public.participantes set vida_atual = greatest(0, least(vida_max, vida_atual + p_delta)) where id = r.id returning vida_atual into v;
    if v = 0 then perform public._cond(r, 'inconsciencia'); end if;
  end if;
end $$;

create function public._inicio_turno(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r public.participantes; e jsonb; c record; v_dano int := 0; v_pode boolean := true; b jsonb; k text; n int;
begin
  select * into r from public.participantes where id = p_id;
  e := public._efeitos(r);
  for c in select x.* from public.condicoes x where coalesce(e->'cond','{}') ? x.id loop
    v_dano := v_dano + public._j(c.efeito,'dano_turno');
    if public._j(c.efeito,'sem_acao') = 1 then v_pode := false; end if;
    n := (e->'cond'->>c.id)::int;
    if c.duracao is not null then
      e := case when n <= 1 then e #- array['cond',c.id] else jsonb_set(e, array['cond',c.id], to_jsonb(n-1)) end;
    end if;
  end loop;
  for k, b in select * from jsonb_each(coalesce(e->'buff','{}')) loop
    n := public._j(b,'turnos');
    e := case when n <= 1 then e #- array['buff',k] else jsonb_set(e, array['buff',k,'turnos'], to_jsonb(n-1)) end;
  end loop;
  perform public._gravar_efeitos(r, e);
  if v_dano > 0 then perform public._log(r.combate_id, format('%s sofre %s por condições', r.nome, v_dano)); perform public._vida(r, -v_dano); end if;
  select * into r from public.participantes where id = p_id;
  if r.vida_atual = 0 then v_pode := false; end if;
  return v_pode;
end $$;

create function public._avancar(p_combate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.combates; ids uuid[]; i int; n int; t int := 0;
begin
  select * into c from public.combates where id = p_combate;
  select array_agg(id order by iniciativa desc nulls last, nome) into ids from public.participantes where combate_id = p_combate;
  n := coalesce(array_length(ids,1),0); if n = 0 then raise exception 'Sem participantes.'; end if;
  i := coalesce(array_position(ids, c.vez), 0);
  loop
    t := t + 1; i := i + 1;
    if i > n then i := 1; c.rodada := c.rodada + 1; end if;
    update public.combates set vez = ids[i], rodada = greatest(c.rodada,1), agiu = false where id = p_combate;
    exit when public._inicio_turno(ids[i]) or t >= n;
    perform public._log(p_combate, (select nome from public.participantes where id = ids[i]) || ' não pode agir neste turno');
  end loop;
  perform public._log(p_combate, format('Rodada %s: vez de %s', greatest(c.rodada,1), (select nome from public.participantes where id = ids[i])));
end $$;

create function public.rolar_iniciativa(p_combate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.participantes; d int; m int;
begin
  perform public.exigir_mestre();
  if not public.combate_ativo(p_combate) then raise exception 'O combate não está ativo.'; end if;
  for r in select * from public.participantes where combate_id = p_combate loop
    if r.personagem_id is not null then select iniciativa_bonus, vigor_atual, vigor_max into m, r.vigor_atual, r.vigor_max from public.personagens where id = r.personagem_id;
    else select resistencia into m from public.monstros where id = r.monstro_id; end if;
    d := public._d10();
    update public.participantes set iniciativa = d + coalesce(m,0), vigor_atual = r.vigor_atual, vigor_max = r.vigor_max where id = r.id;
  end loop;
  update public.combates set rodada = 0, vez = null where id = p_combate;
  perform public._avancar(p_combate);
end $$;

create function public._pode_agir(r public.participantes) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.eh_mestre() or (r.personagem_id is not null and public.eh_dono(r.personagem_id)) $$;

create function public.proximo_turno(p_combate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.combates; r public.participantes;
begin
  select * into c from public.combates where id = p_combate and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  select * into r from public.participantes where id = c.vez;
  if not public.eh_mestre() and (r.id is null or not public._pode_agir(r)) then raise exception 'Não é a sua vez.' using errcode = '42501'; end if;
  perform public._motor(true); perform public._avancar(p_combate); perform public._motor(false);
end $$;

-- Ação do turno: atacar | habilidade | defender | esquivar | item
create function public.agir(p_ator uuid, p_acao text, p_alvo uuid default null, p_habilidade text default null, p_item uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  a public.participantes; t public.participantes; c public.combates; p public.personagens; m public.monstros;
  h public.habilidades; eq public.equipamentos; it public.itens; fx jsonb := '{}'; e jsonb; d int; v_attr int := 0; v_prof int := 0;
  v_bonus int; v_def int; v_base int; v_dano int; v_msg text; v_fogo boolean := false; v_haki boolean; v_red int; v_dc int; v_res int;
begin
  select * into a from public.participantes where id = p_ator;
  if not found or not public._pode_agir(a) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into c from public.combates where id = a.combate_id and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  if c.vez is distinct from a.id then raise exception 'Não é a vez de %.', a.nome; end if;
  if c.agiu then raise exception 'A ação deste turno já foi usada.'; end if;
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
      v_dano := public._j(fx,'valor') + greatest(0, public._mod((to_jsonb(p)->>coalesce(fx->>'atributo','inteligencia'))::int)) + public._valor(a,'cura');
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
          e := e || jsonb_build_object('buff', coalesce(e->'buff','{}') || jsonb_build_object(h.id, fx - 'tipo' - 'alvo' - 'condicao'));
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
          v_base := coalesce((fx->>'dano')::int - case when eq.dano = 3 then 2 else 0 end, eq.dano);
          v_base := greatest(v_base, eq.dano);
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
          perform public._cond(t, fx->>'condicao', (fx->>'turnos')::int); end if;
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
  update public.combates set agiu = true where id = c.id;
  perform public._log(c.id, v_msg);
  perform public._motor(false);
  return v_msg;
end $$;

create function public._fim_combate() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'encerrado' and old.status = 'ativo' then
    update public.personagens q set efeitos = case when (q.efeitos->'cond') ? 'cansaco'
        then jsonb_build_object('cond', jsonb_build_object('cansaco', 99)) else '{}' end
      where q.sistema = 'd10' and exists (select 1 from public.participantes x where x.combate_id = new.id and x.personagem_id = q.id);
  end if;
  return null;
end $$;
create trigger z_fim after update on public.combates for each row execute function public._fim_combate();
-- O vigor mostrado no combate acompanha a ficha.
create function public._sync_vigor() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.participantes p set vigor_atual = new.vigor_atual, vigor_max = new.vigor_max
   where p.personagem_id = new.id and new.sistema = 'd10' and public.combate_ativo(p.combate_id);
  return null;
end $$;
create trigger e_vigor after update of vigor_atual, vigor_max on public.personagens for each row execute function public._sync_vigor();

-- O mestre aplica ou remove condições (água, Kairouseki etc.) na ficha ou no participante.
create function public.definir_condicao(p_cond text, p_ativa boolean, p_personagem uuid default null, p_participante uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.participantes; e jsonb; c public.condicoes;
begin
  perform public.exigir_mestre();
  select * into c from public.condicoes where id = p_cond; if not found then raise exception 'Condição inválida.'; end if;
  if p_participante is not null then
    select * into r from public.participantes where id = p_participante;
    if not found or not public.combate_ativo(r.combate_id) then raise exception 'Participante não está em combate ativo.'; end if;
  else
    select * into r from public.participantes x where x.personagem_id = p_personagem and public.combate_ativo(x.combate_id);
    if not found then r.id := null; r.personagem_id := p_personagem; end if;
  end if;
  e := public._efeitos(r);
  if p_ativa then e := e || jsonb_build_object('cond', coalesce(e->'cond','{}') || jsonb_build_object(p_cond, coalesce(c.duracao, 99)));
  else e := e #- array['cond', p_cond]; end if;
  perform public._gravar_efeitos(r, e);
  if r.id is not null then perform public._log(r.combate_id, format('%s: %s %s', r.nome, c.nome, case when p_ativa then 'aplicado(a)' else 'removido(a)' end)); end if;
end $$;

-- ---------- PERMISSÕES ------------------------------------------------
do $$
declare t text; f record;
begin
  foreach t in array array['classes','racas','pericias','frutas','haki_tipos','habilidades','condicoes','equipamentos',
                           'proficiencias','haki_personagem','progressao','transacoes'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
  foreach t in array array['classes','racas','pericias','frutas','haki_tipos','habilidades','condicoes','equipamentos'] loop
    execute format('create policy ver on public.%I for select to authenticated using (public.eh_ativo())', t);
    execute format('create policy mestre on public.%I for all to authenticated using (public.eh_mestre()) with check (public.eh_mestre())', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['proficiencias','haki_personagem','progressao','transacoes'] loop
    execute format('create policy ver on public.%I for select to authenticated using (public.eh_mestre() or public.eh_dono(personagem_id))', t);
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like '\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
do $$
declare s text;
begin
  foreach s in array array['montar_personagem(uuid,text,text,text,text,jsonb)','pendencias(uuid)','evoluir(uuid,text,text)',
    'conceder_xp(uuid,int)','definir_fruta(uuid,text,boolean)','definir_haki(uuid,text,int,boolean)','definir_proficiencia(uuid,text,int)',
    'descansar(uuid)','habilidades_de(uuid)','testar(uuid,text,int)','rolar_iniciativa(uuid)','definir_condicao(text,boolean,uuid,uuid)','proximo_turno(uuid)','agir(uuid,text,uuid,text,uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', s);
    execute format('grant execute on function public.%s to authenticated', s);
  end loop;
end $$;

-- >>> CONTEÚDO (gerado por scripts/catalogo.py)
insert into public.pericias (id,nome,grupo,atributo) values
  ('atletismo', 'Atletismo', 'Físicas', 'forca'),
  ('acrobacia', 'Acrobacia', 'Físicas', 'destreza'),
  ('furtividade', 'Furtividade', 'Físicas', 'destreza'),
  ('espadas', 'Espadas', 'Combate', 'forca'),
  ('armas_fogo', 'Armas de fogo', 'Combate', 'destreza'),
  ('artes_marciais', 'Artes marciais', 'Combate', 'forca'),
  ('medicina', 'Medicina', 'Conhecimento', 'inteligencia'),
  ('engenharia', 'Engenharia', 'Conhecimento', 'inteligencia'),
  ('historia', 'História', 'Conhecimento', 'inteligencia'),
  ('navegacao', 'Navegação', 'Exploração', 'sabedoria'),
  ('sobrevivencia', 'Sobrevivência', 'Exploração', 'sabedoria'),
  ('investigacao', 'Investigação', 'Exploração', 'inteligencia'),
  ('persuasao', 'Persuasão', 'Sociais', 'carisma'),
  ('intimidacao', 'Intimidação', 'Sociais', 'carisma'),
  ('enganacao', 'Enganação', 'Sociais', 'carisma'),
  ('observacao', 'Observação', 'Percepção', 'sabedoria'),
  ('intuicao', 'Intuição', 'Percepção', 'sabedoria'),
  ('rastreio', 'Rastreio', 'Percepção', 'sabedoria');

insert into public.classes (id,nome,descricao,atributos,pv,vigor,pericias,vantagens,limitacoes) values
  ('espadachim', 'Espadachim', 'Mestre de lâminas.', array['forca','destreza']::text[], 14, 5, array['espadas','atletismo','intimidacao']::text[], 'Boa vida e dano constante.', 'Poucas opções à distância e de suporte.'),
  ('combatente', 'Combatente', 'Luta corpo a corpo e aguenta a linha de frente.', array['forca','destreza']::text[], 16, 5, array['artes_marciais','atletismo','sobrevivencia']::text[], 'A maior vida do jogo.', 'Pouco Vigor e pouca utilidade fora do combate.'),
  ('atirador', 'Atirador', 'Precisão à distância.', array['destreza']::text[], 12, 6, array['armas_fogo','observacao','furtividade']::text[], 'Ataca de longe com alta precisão.', 'Vida baixa; arma de fogo soma só metade do atributo.'),
  ('navegador', 'Navegador', 'Lê mares, ventos e inimigos.', array['sabedoria']::text[], 12, 7, array['navegacao','observacao','intuicao']::text[], 'Essencial na exploração e controla o campo.', 'Dano baixo.'),
  ('medico', 'Médico', 'Mantém o bando de pé.', array['inteligencia']::text[], 12, 7, array['medicina','intuicao','artes_marciais']::text[], 'A melhor cura do jogo.', 'Dano baixo.'),
  ('engenheiro', 'Engenheiro', 'Inventa e conserta.', array['inteligencia']::text[], 13, 7, array['engenharia','investigacao','armas_fogo']::text[], 'Versátil: dano, defesa e controle.', 'Depende de Vigor.'),
  ('cozinheiro', 'Cozinheiro', 'Alimenta e luta.', array['forca','constituicao','destreza']::text[], 14, 6, array['artes_marciais','sobrevivencia','persuasao']::text[], 'Híbrido de dano e cura.', 'Não é o melhor em nenhum dos dois.'),
  ('musico', 'Músico', 'Inspira aliados e perturba inimigos.', array['carisma']::text[], 11, 8, array['persuasao','acrobacia','enganacao']::text[], 'Muito Vigor e melhor suporte de grupo.', 'A menor vida do jogo.');

insert into public.racas (id,nome,descricao,atributos,limitacoes) values
  ('humano', 'Humano', 'Adaptável e determinado.', array['forca','destreza','constituicao','inteligencia','sabedoria','carisma']::text[], ''),
  ('homem_peixe', 'Homem-peixe', 'Força e domínio da água.', array['forca','constituicao']::text[], 'Precisa de água regularmente.'),
  ('sereiano', 'Sereiano', 'O nadador mais veloz.', array['destreza','carisma']::text[], 'Locomoção em terra limitada antes dos 30 anos.'),
  ('mink', 'Mink', 'Guerreiros com eletricidade natural.', array['destreza','sabedoria']::text[], 'Lua cheia afeta o comportamento (narrativo).'),
  ('gigante', 'Gigante', 'Imenso e resistente.', array['forca','constituicao']::text[], '-1 de DEF e dificuldade em espaços pequenos.'),
  ('skypeano', 'Skypeano', 'Povo das ilhas do céu.', array['sabedoria','inteligencia']::text[], 'Pouca experiência com o mar azul.'),
  ('tontatta', 'Tontatta', 'Pequeno, rápido e muito forte.', array['destreza','forca']::text[], 'Muito confiante; dificuldade com objetos grandes. -2 de vida.'),
  ('cyborg', 'Cyborg', 'Corpo com peças mecânicas.', array['constituicao','inteligencia']::text[], 'Precisa de manutenção; -1 de iniciativa.');

insert into public.frutas (id,nome,categoria,descricao,limitacoes,requisitos) values
  ('gomu', 'Gomu Gomu no Mi', 'paramecia', 'Corpo elástico.', 'Não nada. Vulnerável a cortes.', 'Autorização do mestre.'),
  ('mera', 'Mera Mera no Mi', 'logia', 'Corpo de fogo.', 'Não nada. Haki, água do mar e Kairouseki anulam a defesa de Logia.', 'Autorização do mestre.'),
  ('ushi', 'Ushi Ushi no Mi: Bisão', 'zoan', 'Transforma-se em bisão.', 'Não nada.', 'Autorização do mestre.'),
  ('bara', 'Bara Bara no Mi', 'paramecia', 'O corpo se separa em partes.', 'Não nada. Os pés precisam ficar no chão.', 'Autorização do mestre.');

insert into public.haki_tipos (id,nome,descricao,nivel_minimo) values
  ('observacao', 'Haki da Observação', 'Percepção e antecipação.', 3),
  ('armamento', 'Haki do Armamento', 'Reforço ofensivo e defensivo.', 3),
  ('rei', 'Haki do Rei', 'Pressão sobre a vontade alheia. Só com autorização da campanha.', 5);

insert into public.habilidades (id,origem,dono,nivel,nome,descricao,vigor,efeito) values
  ('espadachim_1', 'classe', 'espadachim', 1, 'Postura de Lâmina', '+1 de dano.', 0, '{"tipo": "passivo", "dano": 1}'),
  ('espadachim_3', 'classe', 'espadachim', 3, 'Corte Cruzado', 'Ataque preciso.', 2, '{"tipo": "ataque", "acerto": 1, "bonus_dano": 1}'),
  ('espadachim_6', 'classe', 'espadachim', 6, 'Aparar', 'Reduz o dano sofrido.', 1, '{"tipo": "efeito", "alvo": "si", "turnos": 2, "reducao": 2}'),
  ('espadachim_7', 'classe', 'espadachim', 7, 'Corte Voador', 'Ataque que rasga a defesa.', 3, '{"tipo": "ataque", "dano": 7, "ignora_def": 1}'),
  ('espadachim_10', 'classe', 'espadachim', 10, 'Corte Supremo', 'Golpe máximo.', 5, '{"tipo": "ataque", "dano": 7, "bonus_dano": 4, "condicao": "sangramento"}'),
  ('espadachim_esp1', 'especializacao', 'espadachim', 5, 'Duelista', '+1 de ataque.', 0, '{"tipo": "passivo", "acerto": 1}'),
  ('espadachim_esp2', 'especializacao', 'espadachim', 5, 'Estilo Múltiplas Lâminas', '+1 de dano.', 0, '{"tipo": "passivo", "dano": 1}'),
  ('combatente_1', 'classe', 'combatente', 1, 'Casca Grossa', '+2 de vida máxima.', 0, '{"tipo": "passivo", "pv": 2}'),
  ('combatente_3', 'classe', 'combatente', 3, 'Sequência de Golpes', 'Golpes encadeados.', 2, '{"tipo": "ataque", "bonus_dano": 2}'),
  ('combatente_6', 'classe', 'combatente', 6, 'Agarrão', 'Imobiliza o alvo.', 2, '{"tipo": "ataque", "condicao": "imobilizacao"}'),
  ('combatente_7', 'classe', 'combatente', 7, 'Impacto Demolidor', 'Pode atordoar.', 4, '{"tipo": "ataque", "dano": 7, "condicao": "atordoamento"}'),
  ('combatente_10', 'classe', 'combatente', 10, 'Fúria dos Punhos', 'Golpe máximo.', 5, '{"tipo": "ataque", "dano": 7, "bonus_dano": 5}'),
  ('combatente_esp1', 'especializacao', 'combatente', 5, 'Muralha', 'Reduz 1 de todo dano físico.', 0, '{"tipo": "passivo", "reducao": 1}'),
  ('combatente_esp2', 'especializacao', 'combatente', 5, 'Pugilista', '+1 de dano.', 0, '{"tipo": "passivo", "dano": 1}'),
  ('atirador_1', 'classe', 'atirador', 1, 'Mira Firme', '+1 de dano.', 0, '{"tipo": "passivo", "dano": 1}'),
  ('atirador_3', 'classe', 'atirador', 3, 'Tiro Certeiro', 'Muito difícil de errar.', 2, '{"tipo": "ataque", "acerto": 2}'),
  ('atirador_6', 'classe', 'atirador', 6, 'Tiro Incapacitante', 'Imobiliza.', 2, '{"tipo": "ataque", "condicao": "imobilizacao"}'),
  ('atirador_7', 'classe', 'atirador', 7, 'Tiro Perfurante', 'Ignora parte da defesa.', 3, '{"tipo": "ataque", "dano": 7, "ignora_def": 2}'),
  ('atirador_10', 'classe', 'atirador', 10, 'Bala do Destino', 'Golpe máximo.', 5, '{"tipo": "ataque", "dano": 7, "bonus_dano": 4, "acerto": 2}'),
  ('atirador_esp1', 'especializacao', 'atirador', 5, 'Franco-atirador', '+1 de ataque.', 0, '{"tipo": "passivo", "acerto": 1}'),
  ('atirador_esp2', 'especializacao', 'atirador', 5, 'Pistoleiro', '+2 de iniciativa.', 0, '{"tipo": "passivo", "iniciativa": 2}'),
  ('navegador_1', 'classe', 'navegador', 1, 'Senso do Tempo', '+1 de iniciativa.', 0, '{"tipo": "passivo", "iniciativa": 1}'),
  ('navegador_3', 'classe', 'navegador', 3, 'Ordem Tática', 'Um aliado ganha +2 de ataque.', 2, '{"tipo": "efeito", "alvo": "aliado", "turnos": 2, "acerto": 2}'),
  ('navegador_6', 'classe', 'navegador', 6, 'Aproveitar o Vento', 'Um aliado ganha +2 de DEF.', 2, '{"tipo": "efeito", "alvo": "aliado", "turnos": 2, "def": 2}'),
  ('navegador_7', 'classe', 'navegador', 7, 'Rajada', 'Derruba e atordoa.', 4, '{"tipo": "efeito", "alvo": "inimigo", "turnos": 1, "condicao": "atordoamento", "resiste": "constituicao", "atributo": "sabedoria"}'),
  ('navegador_10', 'classe', 'navegador', 10, 'Olho da Tormenta', 'Grande bônus para um aliado.', 5, '{"tipo": "efeito", "alvo": "aliado", "turnos": 3, "acerto": 2, "dano": 3}'),
  ('navegador_esp1', 'especializacao', 'navegador', 5, 'Cartógrafo', '+1 de DEF.', 0, '{"tipo": "passivo", "def": 1}'),
  ('navegador_esp2', 'especializacao', 'navegador', 5, 'Meteorologista', '+2 de Vigor.', 0, '{"tipo": "passivo", "vigor": 2}'),
  ('medico_1', 'classe', 'medico', 1, 'Primeiros Socorros', 'Cura um aliado.', 2, '{"tipo": "cura", "valor": 6}'),
  ('medico_3', 'classe', 'medico', 3, 'Antídoto', 'Cura e remove envenenamento.', 2, '{"tipo": "cura", "valor": 5, "remove": "envenenamento"}'),
  ('medico_6', 'classe', 'medico', 6, 'Estancar', 'Cura e remove sangramento.', 2, '{"tipo": "cura", "valor": 6, "remove": "sangramento"}'),
  ('medico_7', 'classe', 'medico', 7, 'Cirurgia de Campo', 'Cura forte.', 4, '{"tipo": "cura", "valor": 12}'),
  ('medico_10', 'classe', 'medico', 10, 'Milagre', 'Cura máxima.', 5, '{"tipo": "cura", "valor": 18}'),
  ('medico_esp1', 'especializacao', 'medico', 5, 'Cirurgião', '+2 em toda cura.', 0, '{"tipo": "passivo", "cura": 2}'),
  ('medico_esp2', 'especializacao', 'medico', 5, 'Farmacêutico', '+2 de Vigor.', 0, '{"tipo": "passivo", "vigor": 2}'),
  ('engenheiro_1', 'classe', 'engenheiro', 1, 'Engenhoca', 'Disparo improvisado.', 1, '{"tipo": "ataque", "atributo": "inteligencia", "dano": 5}'),
  ('engenheiro_3', 'classe', 'engenheiro', 3, 'Barreira Portátil', 'Um aliado reduz dano.', 2, '{"tipo": "efeito", "alvo": "aliado", "turnos": 2, "reducao": 2}'),
  ('engenheiro_6', 'classe', 'engenheiro', 6, 'Rede Lançadora', 'Imobiliza.', 2, '{"tipo": "ataque", "atributo": "inteligencia", "condicao": "imobilizacao"}'),
  ('engenheiro_7', 'classe', 'engenheiro', 7, 'Carga Explosiva', 'Queima o alvo.', 4, '{"tipo": "ataque", "atributo": "inteligencia", "dano": 7, "condicao": "queimadura"}'),
  ('engenheiro_10', 'classe', 'engenheiro', 10, 'Máquina de Guerra', 'Golpe máximo.', 5, '{"tipo": "ataque", "atributo": "inteligencia", "dano": 7, "bonus_dano": 5}'),
  ('engenheiro_esp1', 'especializacao', 'engenheiro', 5, 'Armeiro', '+1 de dano.', 0, '{"tipo": "passivo", "dano": 1}'),
  ('engenheiro_esp2', 'especializacao', 'engenheiro', 5, 'Blindador', '+1 de DEF.', 0, '{"tipo": "passivo", "def": 1}'),
  ('cozinheiro_1', 'classe', 'cozinheiro', 1, 'Lanche de Combate', 'Recupera um aliado.', 2, '{"tipo": "cura", "valor": 4, "atributo": "sabedoria"}'),
  ('cozinheiro_3', 'classe', 'cozinheiro', 3, 'Chute Flamejante', 'Queima o alvo.', 3, '{"tipo": "ataque", "condicao": "queimadura"}'),
  ('cozinheiro_6', 'classe', 'cozinheiro', 6, 'Refeição Reforçada', 'Aliado ganha +2 de dano.', 2, '{"tipo": "efeito", "alvo": "aliado", "turnos": 3, "dano": 2}'),
  ('cozinheiro_7', 'classe', 'cozinheiro', 7, 'Corte de Chef', 'Ataque avançado.', 3, '{"tipo": "ataque", "dano": 7, "acerto": 1}'),
  ('cozinheiro_10', 'classe', 'cozinheiro', 10, 'Banquete de Guerra', 'Cura grande.', 5, '{"tipo": "cura", "valor": 14, "atributo": "sabedoria"}'),
  ('cozinheiro_esp1', 'especializacao', 'cozinheiro', 5, 'Pernas de Aço', '+1 de dano.', 0, '{"tipo": "passivo", "dano": 1}'),
  ('cozinheiro_esp2', 'especializacao', 'cozinheiro', 5, 'Nutricionista', '+2 em toda cura.', 0, '{"tipo": "passivo", "cura": 2}'),
  ('musico_1', 'classe', 'musico', 1, 'Canção de Coragem', 'Aliado ganha +2 de ataque.', 2, '{"tipo": "efeito", "alvo": "aliado", "turnos": 3, "acerto": 2}'),
  ('musico_3', 'classe', 'musico', 3, 'Nota Dissonante', 'Inimigo sofre -2 de ataque.', 2, '{"tipo": "efeito", "alvo": "inimigo", "turnos": 2, "acerto": -2, "resiste": "sabedoria"}'),
  ('musico_6', 'classe', 'musico', 6, 'Balada Revigorante', 'Cura pela música.', 3, '{"tipo": "cura", "valor": 6, "atributo": "carisma"}'),
  ('musico_7', 'classe', 'musico', 7, 'Acalanto', 'Faz o alvo dormir 1 turno.', 4, '{"tipo": "efeito", "alvo": "inimigo", "turnos": 1, "condicao": "atordoamento", "resiste": "sabedoria"}'),
  ('musico_10', 'classe', 'musico', 10, 'Sinfonia do Mar', 'Aliado muito fortalecido.', 5, '{"tipo": "efeito", "alvo": "aliado", "turnos": 3, "acerto": 2, "dano": 3, "reducao": 2}'),
  ('musico_esp1', 'especializacao', 'musico', 5, 'Maestro', '+2 de Vigor.', 0, '{"tipo": "passivo", "vigor": 2}'),
  ('musico_esp2', 'especializacao', 'musico', 5, 'Artista Acrobata', '+1 de DEF.', 0, '{"tipo": "passivo", "def": 1}'),
  ('raca_humano', 'raca', 'humano', 1, 'Determinação', '+1 de Vigor máximo.', 0, '{"tipo": "passivo", "vigor": 1}'),
  ('raca_homem_peixe', 'raca', 'homem_peixe', 1, 'Filho do Mar', 'Respira sob a água e nada com rapidez (se não tiver fruta). +1 de vida.', 0, '{"tipo": "passivo", "pv": 1}'),
  ('raca_sereiano', 'raca', 'sereiano', 1, 'Nado Veloz', 'Respira sob a água; +1 de iniciativa.', 0, '{"tipo": "passivo", "iniciativa": 1}'),
  ('raca_mink', 'raca', 'mink', 1, 'Electro', 'Ataque elétrico que pode atordoar.', 3, '{"tipo": "ataque", "condicao": "atordoamento"}'),
  ('raca_gigante', 'raca', 'gigante', 1, 'Porte Colossal', '+4 de vida e -1 de DEF.', 0, '{"tipo": "passivo", "pv": 4, "def": -1}'),
  ('raca_skypeano', 'raca', 'skypeano', 1, 'Sexto Sentido', '+1 de iniciativa.', 0, '{"tipo": "passivo", "iniciativa": 1}'),
  ('raca_tontatta', 'raca', 'tontatta', 1, 'Pequeno Alvo', '+1 de DEF e -2 de vida.', 0, '{"tipo": "passivo", "pv": -2, "def": 1}'),
  ('raca_cyborg', 'raca', 'cyborg', 1, 'Chassi Reforçado', '+3 de vida e -1 de iniciativa.', 0, '{"tipo": "passivo", "pv": 3, "iniciativa": -1}'),
  ('gomu_1', 'fruta', 'gomu', 1, 'Corpo de Borracha', 'Reduz 1 de dano físico.', 0, '{"tipo": "passivo", "reducao": 1}'),
  ('gomu_3', 'fruta', 'gomu', 3, 'Soco Esticado', 'Alcance e força.', 2, '{"tipo": "ataque", "dano": 5, "acerto": 1}'),
  ('gomu_5', 'fruta', 'gomu', 5, 'Marcha Acelerada', 'Mais ataque e dano por 3 turnos.', 3, '{"tipo": "efeito", "alvo": "si", "turnos": 3, "acerto": 1, "dano": 2}'),
  ('gomu_7', 'fruta', 'gomu', 7, 'Punho Gigante', 'Golpe enorme.', 4, '{"tipo": "ataque", "dano": 7, "bonus_dano": 2}'),
  ('gomu_10', 'fruta', 'gomu', 10, 'Forma Suprema', 'Grande bônus por 3 turnos.', 6, '{"tipo": "efeito", "alvo": "si", "turnos": 3, "acerto": 2, "dano": 3}'),
  ('mera_1', 'fruta', 'mera', 1, 'Corpo Ígneo', 'Reduz 1 de dano físico. Haki atravessa.', 0, '{"tipo": "passivo", "reducao": 1}'),
  ('mera_3', 'fruta', 'mera', 3, 'Punho de Fogo', 'Queima o alvo.', 3, '{"tipo": "ataque", "dano": 5, "condicao": "queimadura"}'),
  ('mera_5', 'fruta', 'mera', 5, 'Muralha de Chamas', '+2 de DEF.', 3, '{"tipo": "efeito", "alvo": "si", "turnos": 2, "def": 2}'),
  ('mera_7', 'fruta', 'mera', 7, 'Lança Flamejante', 'Atravessa defesas.', 4, '{"tipo": "ataque", "dano": 7, "ignora_def": 2}'),
  ('mera_10', 'fruta', 'mera', 10, 'Sol Ardente', 'Golpe máximo.', 6, '{"tipo": "ataque", "dano": 7, "bonus_dano": 5, "condicao": "queimadura"}'),
  ('ushi_1', 'fruta', 'ushi', 1, 'Vigor Bestial', '+3 de vida máxima.', 0, '{"tipo": "passivo", "pv": 3}'),
  ('ushi_3', 'fruta', 'ushi', 3, 'Forma Híbrida', '+2 de dano por 3 turnos.', 2, '{"tipo": "efeito", "alvo": "si", "turnos": 3, "dano": 2}'),
  ('ushi_5', 'fruta', 'ushi', 5, 'Couro Espesso', 'Reduz dano por 3 turnos.', 3, '{"tipo": "efeito", "alvo": "si", "turnos": 3, "reducao": 2}'),
  ('ushi_7', 'fruta', 'ushi', 7, 'Investida', 'Pode atordoar.', 4, '{"tipo": "ataque", "dano": 7, "condicao": "atordoamento"}'),
  ('ushi_10', 'fruta', 'ushi', 10, 'Fera Desperta', 'Grande bônus.', 6, '{"tipo": "efeito", "alvo": "si", "turnos": 3, "dano": 3, "reducao": 2, "acerto": 1}'),
  ('bara_1', 'fruta', 'bara', 1, 'Corpo Separável', '+1 de DEF.', 0, '{"tipo": "passivo", "def": 1}'),
  ('bara_3', 'fruta', 'bara', 3, 'Mão Voadora', 'Ataque de surpresa.', 2, '{"tipo": "ataque", "dano": 5, "acerto": 2}'),
  ('bara_5', 'fruta', 'bara', 5, 'Dispersar', 'Muito difícil de acertar.', 3, '{"tipo": "efeito", "alvo": "si", "turnos": 1, "def": 4}'),
  ('bara_7', 'fruta', 'bara', 7, 'Tornado de Partes', 'Causa sangramento.', 4, '{"tipo": "ataque", "dano": 7, "condicao": "sangramento"}'),
  ('bara_10', 'fruta', 'bara', 10, 'Festival de Lâminas', 'Golpe máximo.', 6, '{"tipo": "ataque", "dano": 7, "bonus_dano": 4, "acerto": 2}'),
  ('haki_observacao_1', 'haki', 'observacao', 1, 'Antecipar', '+2 de DEF por 2 turnos.', 2, '{"tipo": "efeito", "alvo": "si", "turnos": 2, "def": 2}'),
  ('haki_observacao_2', 'haki', 'observacao', 2, 'Ler Intenções', '+2 de ataque por 2 turnos.', 2, '{"tipo": "efeito", "alvo": "si", "turnos": 2, "acerto": 2}'),
  ('haki_observacao_3', 'haki', 'observacao', 3, 'Visão do Instante', '+3 de DEF e +1 de ataque.', 4, '{"tipo": "efeito", "alvo": "si", "turnos": 2, "acerto": 1, "def": 3}'),
  ('haki_armamento_1', 'haki', 'armamento', 1, 'Revestimento', '+2 de dano por 3 turnos; atravessa Logia.', 2, '{"tipo": "efeito", "alvo": "si", "turnos": 3, "dano": 2, "haki": 1}'),
  ('haki_armamento_2', 'haki', 'armamento', 2, 'Couraça', 'Reduz 2 de dano por 3 turnos.', 2, '{"tipo": "efeito", "alvo": "si", "turnos": 3, "reducao": 2}'),
  ('haki_armamento_3', 'haki', 'armamento', 3, 'Emissão', 'Golpe que ignora parte da defesa.', 4, '{"tipo": "ataque", "dano": 7, "haki": 1, "ignora_def": 2, "bonus_dano": 2}'),
  ('haki_rei_1', 'haki', 'rei', 1, 'Intimidar Vontade', 'Atordoa quem falhar.', 4, '{"tipo": "efeito", "alvo": "inimigo", "turnos": 1, "condicao": "atordoamento", "resiste": "sabedoria"}'),
  ('haki_rei_2', 'haki', 'rei', 2, 'Aura Opressora', 'Inimigo sofre -2 de ataque.', 3, '{"tipo": "efeito", "alvo": "inimigo", "turnos": 3, "acerto": -2, "resiste": "sabedoria"}'),
  ('haki_rei_3', 'haki', 'rei', 3, 'Golpe do Soberano', 'Golpe máximo.', 6, '{"tipo": "ataque", "dano": 7, "haki": 1, "bonus_dano": 5}'),
  ('tecnica_1', 'tecnica', '', 3, 'Técnica Especial', 'Base 5 (3 com arma leve).', 2, '{"tipo": "ataque", "dano": 5}'),
  ('tecnica_2', 'tecnica', '', 7, 'Técnica Avançada', 'Base 7 (5 com arma leve).', 4, '{"tipo": "ataque", "dano": 7}');

insert into public.condicoes (id,nome,descricao,duracao,efeito) values
  ('sangramento', 'Sangramento', '2 de dano no início do turno.', 3, '{"dano_turno": 2}'),
  ('envenenamento', 'Envenenamento', '2 de dano por turno e -1 nas rolagens.', 3, '{"dano_turno": 2, "acerto": -1}'),
  ('queimadura', 'Queimadura', '3 de dano no início do turno.', 2, '{"dano_turno": 3}'),
  ('atordoamento', 'Atordoamento', 'Perde o turno.', 1, '{"sem_acao": 1}'),
  ('imobilizacao', 'Imobilização', '-2 de DEF; não pode esquivar.', 2, '{"def": -2}'),
  ('cansaco', 'Cansaço', '-2 nas rolagens até descansar.', null, '{"acerto": -2}'),
  ('inconsciencia', 'Inconsciência', 'Não age; -4 de DEF até ser curado.', null, '{"sem_acao": 1, "def": -4}'),
  ('submerso', 'Submerso (água)', 'Usuário de fruta afunda: não age.', null, '{"sem_acao": 1, "def": -4}'),
  ('kairouseki', 'Kairouseki', 'Anula passivas e poderes de Akuma no Mi.', null, '{"acerto": -2}');

insert into public.equipamentos (id,nome,categoria,raridade,espaco,dano,atributo,pericia,fogo,bonus,requisitos,efeitos,limitacoes) values
  ('desarmado', 'Golpe desarmado', 'Armas leves', 'comum', 'arma', 3, 'forca', 'artes_marciais', false, '{}', '{}', '', ''),
  ('adaga', 'Adaga', 'Armas leves', 'comum', 'arma', 3, 'destreza', 'espadas', false, '{}', '{}', '', ''),
  ('katana', 'Katana', 'Espadas', 'comum', 'arma', 5, 'forca', 'espadas', false, '{}', '{}', '', ''),
  ('florete', 'Florete', 'Espadas', 'comum', 'arma', 3, 'destreza', 'espadas', false, '{"acerto": 1}', '{}', '', ''),
  ('montante', 'Montante', 'Armas pesadas', 'comum', 'arma', 7, 'forca', 'espadas', false, '{}', '{"forca": 13}', '', ''),
  ('manopla', 'Manopla', 'Armas leves', 'comum', 'arma', 5, 'forca', 'artes_marciais', false, '{}', '{}', '', ''),
  ('pistola', 'Pistola', 'Armas de fogo', 'comum', 'arma', 3, 'destreza', 'armas_fogo', true, '{}', '{}', '', ''),
  ('rifle', 'Rifle', 'Armas de fogo', 'comum', 'arma', 5, 'destreza', 'armas_fogo', true, '{}', '{}', '', ''),
  ('canhao', 'Canhão de mão', 'Armas pesadas', 'comum', 'arma', 7, 'destreza', 'armas_fogo', true, '{}', '{"forca": 13}', '', ''),
  ('lamina_lendaria', 'Lâmina Lendária', 'Espadas', 'lendario', 'arma', 5, 'forca', 'espadas', false, '{"dano": 1}', '{"nivel": 5}', '+1 de dano. Não melhora o acerto.', ''),
  ('colete', 'Colete leve', 'Armaduras', 'comum', 'armadura', 0, 'forca', null, false, '{"def": 1}', '{}', '', ''),
  ('couraca', 'Couraça média', 'Armaduras', 'comum', 'armadura', 0, 'forca', null, false, '{"def": 2}', '{"forca": 12}', '', ''),
  ('armadura_pesada', 'Armadura pesada', 'Armaduras', 'comum', 'armadura', 0, 'forca', null, false, '{"def": 3, "iniciativa": -2}', '{"forca": 14}', '', '-2 de iniciativa.'),
  ('anel_vigor', 'Anel do Fôlego', 'Anéis', 'raro', 'anel', 0, 'forca', null, false, '{"vigor": 2}', '{}', '', ''),
  ('anel_vida', 'Anel da Maré', 'Anéis', 'incomum', 'anel', 0, 'forca', null, false, '{"pv": 3}', '{}', '', ''),
  ('colar_reflexo', 'Colar de Concha', 'Colares', 'comum', 'colar', 0, 'forca', null, false, '{"iniciativa": 1}', '{}', '', ''),
  ('bandana', 'Bandana da Sorte', 'Acessórios', 'comum', 'acessorio', 0, 'forca', null, false, '{"pv": 2}', '{}', '', ''),
  ('carne', 'Carne assada', 'Equipamentos especiais', 'comum', 'consumivel', 0, 'forca', null, false, '{"cura": 6}', '{}', '', ''),
  ('bandagem', 'Bandagem', 'Equipamentos especiais', 'comum', 'consumivel', 0, 'forca', null, false, '{"cura": 2, "remove": "sangramento"}', '{}', '', ''),
  ('antidoto', 'Antídoto', 'Equipamentos especiais', 'comum', 'consumivel', 0, 'forca', null, false, '{"remove": "envenenamento"}', '{}', '', '');

commit;
