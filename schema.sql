-- =====================================================================
-- RPG Online (MVP) - esquema do Supabase
-- Execute UMA vez, inteiro, no SQL Editor de um projeto novo.
-- Toda a autorização é feita aqui (RLS, grants e funções), não na interface.
-- =====================================================================
begin;

-- ---------- ACESSOS --------------------------------------------------
create table public.perfis (
  id        uuid primary key references auth.users(id) on delete cascade,
  nome      text not null check (char_length(nome) between 1 and 60),
  email     text,
  papel     text not null default 'jogador' check (papel in ('mestre','jogador')),
  ativo     boolean not null default false,
  criado_em timestamptz not null default now()
);
create unique index um_unico_mestre on public.perfis (papel) where papel = 'mestre';

create function public.eh_ativo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis where id = auth.uid() and ativo)
$$;

create function public.eh_mestre() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis where id = auth.uid() and ativo and papel = 'mestre')
$$;

-- Toda conta nova nasce como jogador INATIVO (sem acesso a nada).
create function public.ao_criar_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome, email)
  values (new.id,
          left(coalesce(nullif(btrim(new.raw_user_meta_data->>'nome'), ''),
                        nullif(split_part(new.email, '@', 1), ''), 'Jogador'), 60),
          new.email);
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.ao_criar_usuario();

create function public.limitar_jogadores() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.papel = 'jogador' and new.ativo then
    perform pg_advisory_xact_lock(hashtext('limite_jogadores'));
    if (select count(*) from public.perfis
         where papel = 'jogador' and ativo and id <> new.id) >= 5 then
      raise exception 'Limite de 5 jogadores ativos atingido.';
    end if;
  end if;
  if new.papel = 'mestre' and not new.ativo then
    raise exception 'O mestre não pode ser desativado.';
  end if;
  return new;
end $$;
create trigger limitar_jogadores before insert or update on public.perfis
  for each row execute function public.limitar_jogadores();

-- Só pelo SQL Editor: define quem é o mestre.
create function public.promover_mestre(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.perfis set papel = 'mestre', ativo = true where lower(email) = lower(p_email);
  if not found then raise exception 'Nenhuma conta com o e-mail %', p_email; end if;
end $$;

-- ---------- UTILITÁRIO: versão de registro ---------------------------
create function public.incrementar_versao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.versao := old.versao + 1;
  return new;
end $$;

-- ---------- IMAGENS --------------------------------------------------
create table public.imagens (
  id        uuid primary key default gen_random_uuid(),
  dono_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dados     text not null check (char_length(dados) <= 400000
              and dados ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
  criado_em timestamptz not null default now()
);

-- ---------- PERSONAGENS ----------------------------------------------
create table public.personagens (
  id           uuid primary key default gen_random_uuid(),
  dono_id      uuid not null unique references public.perfis(id) on delete cascade,
  nome         text not null default 'Novo personagem' check (char_length(nome) between 1 and 80),
  imagem_id    uuid references public.imagens(id) on delete set null,
  raca         text not null default '' check (char_length(raca) <= 80),
  classe       text not null default '' check (char_length(classe) <= 80),
  nivel        int  not null default 1  check (nivel between 1 and 1000),
  xp           int  not null default 0  check (xp >= 0),
  forca        int  not null default 10 check (forca between 0 and 1000),
  destreza     int  not null default 10 check (destreza between 0 and 1000),
  constituicao int  not null default 10 check (constituicao between 0 and 1000),
  inteligencia int  not null default 10 check (inteligencia between 0 and 1000),
  sabedoria    int  not null default 10 check (sabedoria between 0 and 1000),
  carisma      int  not null default 10 check (carisma between 0 and 1000),
  vida_atual   int  not null default 10 check (vida_atual >= 0),
  vida_max     int  not null default 10 check (vida_max between 0 and 1000000),
  defesa       int  not null default 10 check (defesa between 0 and 1000),
  habilidades  text not null default '' check (char_length(habilidades) <= 20000),
  pericias     text not null default '' check (char_length(pericias) <= 20000),
  dinheiro     numeric(14,2) not null default 0 check (dinheiro >= 0),
  historia     text not null default '' check (char_length(historia) <= 50000),
  descricao    text not null default '' check (char_length(descricao) <= 20000),
  versao       int  not null default 1
);

-- Quais campos da ficha padrão o dono pode editar (o mestre decide).
create table public.permissoes_campos (
  campo         text primary key,
  jogador_edita boolean not null
);
insert into public.permissoes_campos (campo, jogador_edita) values
  ('nome',true),('imagem',true),('raca',true),('classe',true),('nivel',false),('xp',false),
  ('forca',false),('destreza',false),('constituicao',false),('inteligencia',false),
  ('sabedoria',false),('carisma',false),('vida_atual',true),('vida_max',false),('defesa',false),
  ('habilidades',true),('pericias',true),('inventario',true),('dinheiro',true),
  ('historia',true),('descricao',true);

create function public.pode_editar(p_campo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select jogador_edita from public.permissoes_campos where campo = p_campo), false)
$$;

create function public.eh_dono(p_personagem uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.personagens p
                  where p.id = p_personagem and p.dono_id = auth.uid()) and public.eh_ativo()
$$;

create function public.proteger_ficha() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; v_old jsonb := to_jsonb(old); v_new jsonb := to_jsonb(new);
begin
  if new.id <> old.id or new.dono_id <> old.dono_id then
    raise exception 'O vínculo da ficha não pode ser alterado.';
  end if;
  if auth.uid() is not null and not public.eh_mestre() then
    for k in select jsonb_object_keys(v_new) loop
      -- imagem_id nulo por exclusão da imagem (on delete set null) continua sujeito à permissão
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
create trigger a_proteger_ficha before update on public.personagens
  for each row execute function public.proteger_ficha();
create trigger b_versao before update on public.personagens
  for each row execute function public.incrementar_versao();

create function public.criar_personagem(p_dono uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_dono uuid := coalesce(p_dono, auth.uid()); v_id uuid;
begin
  if not public.eh_ativo() or (v_dono <> auth.uid() and not public.eh_mestre()) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.perfis where id = v_dono and papel = 'jogador' and ativo) then
    raise exception 'A ficha precisa pertencer a um jogador ativo.';
  end if;
  insert into public.personagens (dono_id) values (v_dono) returning id into v_id;
  return v_id;
end $$;

-- ---------- CAMPOS PERSONALIZADOS ------------------------------------
create table public.campos_personalizados (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null check (char_length(btrim(nome)) between 1 and 60),
  descricao     text not null default '' check (char_length(descricao) <= 500),
  tipo          text not null check (tipo in ('numero','texto')),
  jogador_edita boolean not null default false,
  criado_em     timestamptz not null default now(),
  versao        int not null default 1
);
create table public.valores_campos (
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  campo_id      uuid not null references public.campos_personalizados(id) on delete cascade,
  valor         text not null default '' check (char_length(valor) <= 5000),
  versao        int not null default 1,
  primary key (personagem_id, campo_id)
);

create function public.validar_valor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.personagem_id <> old.personagem_id or new.campo_id <> old.campo_id) then
    raise exception 'O vínculo do valor não pode ser alterado.';
  end if;
  if new.valor <> '' and new.valor !~ '^-?[0-9]{1,15}(\.[0-9]{1,6})?$'
     and (select tipo from public.campos_personalizados where id = new.campo_id) = 'numero' then
    raise exception 'Este campo aceita apenas números.';
  end if;
  return new;
end $$;
create trigger a_validar before insert or update on public.valores_campos
  for each row execute function public.validar_valor();
create trigger b_versao before update on public.valores_campos
  for each row execute function public.incrementar_versao();

create function public.travar_tipo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.tipo <> old.tipo then raise exception 'O tipo do campo não pode ser alterado.'; end if;
  return new;
end $$;
create trigger a_tipo before update on public.campos_personalizados
  for each row execute function public.travar_tipo();
create trigger b_versao before update on public.campos_personalizados
  for each row execute function public.incrementar_versao();

-- ---------- INVENTÁRIO -----------------------------------------------
create table public.itens (
  id            uuid primary key default gen_random_uuid(),
  personagem_id uuid not null references public.personagens(id) on delete cascade,
  nome          text not null check (char_length(btrim(nome)) between 1 and 100),
  quantidade    int  not null default 1 check (quantidade between 0 and 1000000),
  descricao     text not null default '' check (char_length(descricao) <= 2000),
  equipado      boolean not null default false,
  criado_em     timestamptz not null default now(),
  versao        int not null default 1
);
create index on public.itens (personagem_id);
create trigger b_versao before update on public.itens
  for each row execute function public.incrementar_versao();

-- ---------- MONSTROS (somente mestre) --------------------------------
create table public.monstros (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(btrim(nome)) between 1 and 80),
  imagem_id   uuid references public.imagens(id) on delete set null,
  descricao   text not null default '' check (char_length(descricao) <= 10000),
  vida_atual  int not null default 10 check (vida_atual >= 0),
  vida_max    int not null default 10 check (vida_max between 0 and 1000000),
  defesa      int not null default 10 check (defesa between 0 and 1000),
  ataque      text not null default '' check (char_length(ataque) <= 500),
  dano        text not null default '' check (char_length(dano) <= 500),
  habilidades text not null default '' check (char_length(habilidades) <= 10000),
  observacoes text not null default '' check (char_length(observacoes) <= 10000),
  criado_em   timestamptz not null default now(),
  versao      int not null default 1
);
create function public.validar_monstro() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.vida_atual > new.vida_max then
    if tg_op = 'UPDATE' and new.vida_atual is distinct from old.vida_atual and new.vida_max = old.vida_max then
      raise exception 'A vida atual não pode passar da máxima.';
    end if;
    new.vida_atual := new.vida_max;
  end if;
  return new;
end $$;
create trigger a_validar before insert or update on public.monstros
  for each row execute function public.validar_monstro();
create trigger b_versao before update on public.monstros
  for each row execute function public.incrementar_versao();

-- ---------- COMBATES -------------------------------------------------
create table public.combates (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null check (char_length(btrim(nome)) between 1 and 80),
  status       text not null default 'ativo' check (status in ('ativo','encerrado')),
  iniciado_em  timestamptz not null default now(),
  encerrado_em timestamptz
);
create unique index um_combate_ativo on public.combates (status) where status = 'ativo';

-- Dados PÚBLICOS do participante. Futuramente, tokens/posições referenciam esta tabela.
create table public.participantes (
  id            uuid primary key default gen_random_uuid(),
  combate_id    uuid not null references public.combates(id) on delete cascade,
  tipo          text not null check (tipo in ('personagem','monstro')),
  personagem_id uuid references public.personagens(id) on delete set null,
  monstro_id    uuid references public.monstros(id) on delete set null,
  nome          text not null,
  imagem_id     uuid references public.imagens(id) on delete set null,
  descricao     text not null default '',
  vida_atual    int not null,
  vida_max      int not null,
  iniciativa    int check (iniciativa between -1000 and 1000),
  condicoes     text not null default '' check (char_length(condicoes) <= 1000),
  versao        int not null default 1,
  unique (combate_id, personagem_id)
);
create index on public.participantes (combate_id);

create table public.eventos_combate (
  id         bigint generated always as identity primary key,
  combate_id uuid not null references public.combates(id) on delete cascade,
  texto      text not null check (char_length(btrim(texto)) between 1 and 1200),
  criado_em  timestamptz not null default now()
);
create index on public.eventos_combate (combate_id, id);

create function public.combate_ativo(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.combates where id = p_id and status = 'ativo')
$$;

create function public.registrar_mudancas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.vida_atual < old.vida_atual and new.vida_max = old.vida_max then
    insert into public.eventos_combate (combate_id, texto) values (new.combate_id,
      format('%s: dano de %s (vida %s/%s)', new.nome, old.vida_atual - new.vida_atual, new.vida_atual, new.vida_max));
  elsif new.vida_atual > old.vida_atual and new.vida_max = old.vida_max then
    insert into public.eventos_combate (combate_id, texto) values (new.combate_id,
      format('%s: cura de %s (vida %s/%s)', new.nome, new.vida_atual - old.vida_atual, new.vida_atual, new.vida_max));
  end if;
  if new.condicoes is distinct from old.condicoes then
    insert into public.eventos_combate (combate_id, texto) values (new.combate_id,
      format('%s: condições/efeitos: %s', new.nome, coalesce(nullif(new.condicoes, ''), 'nenhum')));
  end if;
  if new.iniciativa is distinct from old.iniciativa then
    insert into public.eventos_combate (combate_id, texto) values (new.combate_id,
      format('%s: iniciativa %s', new.nome, coalesce(new.iniciativa::text, 'removida')));
  end if;
  return new;
end $$;
create trigger registrar_mudancas after update on public.participantes
  for each row execute function public.registrar_mudancas();
create trigger b_versao before update on public.participantes
  for each row execute function public.incrementar_versao();

-- A ficha é a fonte da vida do personagem: reflete no combate ativo.
create function public.sincronizar_participante() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.participantes p
     set nome = new.nome, imagem_id = new.imagem_id, vida_atual = new.vida_atual, vida_max = new.vida_max
   where p.personagem_id = new.id and public.combate_ativo(p.combate_id)
     and (p.nome, p.imagem_id, p.vida_atual, p.vida_max)
         is distinct from (new.nome, new.imagem_id, new.vida_atual, new.vida_max);
  return new;
end $$;
create trigger sincronizar_participante after update on public.personagens
  for each row execute function public.sincronizar_participante();

create function public.exigir_mestre() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.eh_mestre() then raise exception 'Apenas o mestre pode fazer isso.' using errcode = '42501'; end if;
end $$;

create function public.adicionar_participante(p_combate uuid, p_personagem uuid default null, p_monstro uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_nome text; v_n int; p public.personagens; m public.monstros;
begin
  perform public.exigir_mestre();
  perform 1 from public.combates where id = p_combate and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  if (p_personagem is null) = (p_monstro is null) then raise exception 'Informe um personagem OU um monstro.'; end if;
  if p_personagem is not null then
    select * into p from public.personagens where id = p_personagem;
    if not found then raise exception 'Personagem não encontrado.'; end if;
    if exists (select 1 from public.participantes where combate_id = p_combate and personagem_id = p_personagem) then
      raise exception '% já está no combate.', p.nome;
    end if;
    insert into public.participantes (combate_id, tipo, personagem_id, nome, imagem_id, vida_atual, vida_max)
    values (p_combate, 'personagem', p.id, p.nome, p.imagem_id, p.vida_atual, p.vida_max)
    returning id, nome into v_id, v_nome;
  else
    select * into m from public.monstros where id = p_monstro;
    if not found then raise exception 'Monstro não encontrado.'; end if;
    v_nome := m.nome; v_n := 1;
    while exists (select 1 from public.participantes where combate_id = p_combate and nome = v_nome) loop
      v_n := v_n + 1; v_nome := m.nome || ' ' || v_n;
    end loop;
    insert into public.participantes (combate_id, tipo, monstro_id, nome, imagem_id, descricao, vida_atual, vida_max)
    values (p_combate, 'monstro', m.id, v_nome, m.imagem_id, m.descricao, m.vida_atual, m.vida_max)
    returning id into v_id;
  end if;
  insert into public.eventos_combate (combate_id, texto) values (p_combate, v_nome || ' entrou no combate');
  return v_id;
end $$;

create function public.iniciar_combate(p_nome text, p_personagens uuid[] default '{}', p_monstros uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v uuid;
begin
  perform public.exigir_mestre();
  if exists (select 1 from public.combates where status = 'ativo') then
    raise exception 'Já existe um combate ativo.';
  end if;
  insert into public.combates (nome) values (p_nome) returning id into v_id;
  insert into public.eventos_combate (combate_id, texto) values (v_id, 'Combate iniciado');
  foreach v in array p_personagens loop perform public.adicionar_participante(v_id, v, null); end loop;
  foreach v in array p_monstros loop perform public.adicionar_participante(v_id, null, v); end loop;
  return v_id;
end $$;

create function public.remover_participante(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.participantes;
begin
  perform public.exigir_mestre();
  select * into r from public.participantes where id = p_id;
  if not found or not public.combate_ativo(r.combate_id) then raise exception 'Participante não está em combate ativo.'; end if;
  delete from public.participantes where id = p_id;
  insert into public.eventos_combate (combate_id, texto) values (r.combate_id, r.nome || ' saiu do combate');
end $$;

-- Dano (delta negativo) e cura (positivo), aplicados atomicamente no banco.
create function public.ajustar_vida(p_id uuid, p_delta int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.participantes;
begin
  perform public.exigir_mestre();
  if p_delta is null or abs(p_delta) > 1000000 then raise exception 'Valor inválido.'; end if;
  select * into r from public.participantes where id = p_id for update;
  if not found or not public.combate_ativo(r.combate_id) then raise exception 'Participante não está em combate ativo.'; end if;
  if r.personagem_id is not null then
    update public.personagens set vida_atual = greatest(0, least(vida_max, vida_atual + p_delta))
     where id = r.personagem_id;
  else
    update public.participantes set vida_atual = greatest(0, least(vida_max, vida_atual + p_delta))
     where id = p_id;
  end if;
end $$;

create function public.encerrar_combate(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_mestre();
  update public.combates set status = 'encerrado', encerrado_em = now() where id = p_id and status = 'ativo';
  if not found then raise exception 'O combate não está ativo.'; end if;
  insert into public.eventos_combate (combate_id, texto) values (p_id, 'Combate encerrado');
end $$;

-- ---------- ROLAGENS (sorteadas no banco) ----------------------------
create table public.rolagens (
  id          bigint generated always as identity primary key,
  autor_id    uuid references public.perfis(id) on delete set null,
  autor_nome  text not null,
  dado        int not null,
  modificador int not null,
  resultados  int[] not null,
  total       int not null,
  privada     boolean not null default false,
  criado_em   timestamptz not null default now()
);

create function public.rolar(p_dado int, p_quantidade int default 1, p_modificador int default 0, p_privada boolean default false)
returns public.rolagens language plpgsql security definer set search_path = '' as $$
declare v_res int[]; r public.rolagens;
begin
  if not public.eh_ativo() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if p_dado is null or p_dado not in (4,6,8,10,12,20,100) then raise exception 'Dado inválido.'; end if;
  if p_quantidade is null or p_quantidade not between 1 and 20 then raise exception 'Role de 1 a 20 dados.'; end if;
  if p_modificador is null or abs(p_modificador) > 1000 then raise exception 'Modificador inválido.'; end if;
  if coalesce(p_privada, false) and not public.eh_mestre() then
    raise exception 'Apenas o mestre faz rolagens privadas.' using errcode = '42501';
  end if;
  select array_agg(1 + floor(random() * p_dado)::int) into v_res from generate_series(1, p_quantidade);
  insert into public.rolagens (autor_id, autor_nome, dado, modificador, resultados, total, privada)
  select id, nome, p_dado, p_modificador, v_res,
         (select sum(x) from unnest(v_res) x) + p_modificador, coalesce(p_privada, false)
    from public.perfis where id = auth.uid()
  returning * into r;
  return r;
end $$;

-- ---------- LIMPEZA DE IMAGENS SUBSTITUÍDAS --------------------------
create function public.limpar_imagem() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.imagem_id is not null and (tg_op = 'DELETE' or old.imagem_id is distinct from new.imagem_id) then
    delete from public.imagens i where i.id = old.imagem_id
      and not exists (select 1 from public.personagens where imagem_id = i.id)
      and not exists (select 1 from public.monstros where imagem_id = i.id)
      and not exists (select 1 from public.participantes where imagem_id = i.id);
  end if;
  return null;
end $$;
create trigger z_limpar_imagem after update or delete on public.personagens
  for each row execute function public.limpar_imagem();
create trigger z_limpar_imagem after update or delete on public.monstros
  for each row execute function public.limpar_imagem();

-- ---------- PRIVILÉGIOS ----------------------------------------------
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to authenticated;
grant select on public.perfis, public.imagens, public.personagens, public.permissoes_campos,
  public.campos_personalizados, public.valores_campos, public.itens, public.monstros,
  public.combates, public.participantes, public.eventos_combate, public.rolagens to authenticated;
grant update (nome, ativo) on public.perfis to authenticated;
grant insert (dados), delete on public.imagens to authenticated;
grant update, delete on public.personagens to authenticated;
grant update (jogador_edita) on public.permissoes_campos to authenticated;
grant insert, update, delete on public.campos_personalizados, public.valores_campos,
  public.itens, public.monstros to authenticated;
grant update (iniciativa, condicoes) on public.participantes to authenticated;
grant insert (combate_id, texto) on public.eventos_combate to authenticated;

grant execute on function public.eh_ativo(), public.eh_mestre(), public.eh_dono(uuid),
  public.pode_editar(text), public.combate_ativo(uuid), public.criar_personagem(uuid),
  public.iniciar_combate(text, uuid[], uuid[]), public.adicionar_participante(uuid, uuid, uuid),
  public.remover_participante(uuid), public.ajustar_vida(uuid, int), public.encerrar_combate(uuid),
  public.rolar(int, int, int, boolean) to authenticated;

-- ---------- ROW LEVEL SECURITY ---------------------------------------
alter table public.perfis                enable row level security;
alter table public.imagens               enable row level security;
alter table public.personagens           enable row level security;
alter table public.permissoes_campos     enable row level security;
alter table public.campos_personalizados enable row level security;
alter table public.valores_campos        enable row level security;
alter table public.itens                 enable row level security;
alter table public.monstros              enable row level security;
alter table public.combates              enable row level security;
alter table public.participantes         enable row level security;
alter table public.eventos_combate       enable row level security;
alter table public.rolagens              enable row level security;

create policy ver on public.perfis for select to authenticated
  using (id = auth.uid() or public.eh_mestre());
create policy mestre_edita on public.perfis for update to authenticated
  using (public.eh_mestre()) with check (public.eh_mestre());

create policy ver on public.imagens for select to authenticated using (
  public.eh_ativo() and (
    public.eh_mestre() or dono_id = auth.uid()
    or exists (select 1 from public.participantes pa where pa.imagem_id = imagens.id)
    or exists (select 1 from public.personagens pe where pe.imagem_id = imagens.id and pe.dono_id = auth.uid())));
create policy criar on public.imagens for insert to authenticated
  with check (public.eh_ativo() and dono_id = auth.uid());
create policy apagar on public.imagens for delete to authenticated
  using (public.eh_mestre() or (public.eh_ativo() and dono_id = auth.uid()
         and not exists (select 1 from public.personagens pe where pe.imagem_id = imagens.id)
         and not exists (select 1 from public.participantes pa where pa.imagem_id = imagens.id)));

create policy ver on public.personagens for select to authenticated
  using (public.eh_mestre() or (dono_id = auth.uid() and public.eh_ativo()));
create policy editar on public.personagens for update to authenticated
  using (public.eh_mestre() or (dono_id = auth.uid() and public.eh_ativo()))
  with check (public.eh_mestre() or (dono_id = auth.uid() and public.eh_ativo()));
create policy apagar on public.personagens for delete to authenticated using (public.eh_mestre());

create policy ver on public.permissoes_campos for select to authenticated using (public.eh_ativo());
create policy mestre_edita on public.permissoes_campos for update to authenticated
  using (public.eh_mestre()) with check (public.eh_mestre());

create policy ver on public.campos_personalizados for select to authenticated using (public.eh_ativo());
create policy mestre on public.campos_personalizados for all to authenticated
  using (public.eh_mestre()) with check (public.eh_mestre());

create policy ver on public.valores_campos for select to authenticated
  using (public.eh_mestre() or public.eh_dono(personagem_id));
create policy criar on public.valores_campos for insert to authenticated with check (
  public.eh_mestre() or (public.eh_dono(personagem_id) and exists (
    select 1 from public.campos_personalizados c where c.id = campo_id and c.jogador_edita)));
create policy editar on public.valores_campos for update to authenticated
  using (public.eh_mestre() or (public.eh_dono(personagem_id) and exists (
    select 1 from public.campos_personalizados c where c.id = campo_id and c.jogador_edita)))
  with check (public.eh_mestre() or (public.eh_dono(personagem_id) and exists (
    select 1 from public.campos_personalizados c where c.id = campo_id and c.jogador_edita)));
create policy apagar on public.valores_campos for delete to authenticated using (public.eh_mestre());

create policy ver on public.itens for select to authenticated
  using (public.eh_mestre() or public.eh_dono(personagem_id));
create policy criar on public.itens for insert to authenticated
  with check (public.eh_mestre() or (public.eh_dono(personagem_id) and public.pode_editar('inventario')));
create policy editar on public.itens for update to authenticated
  using (public.eh_mestre() or (public.eh_dono(personagem_id) and public.pode_editar('inventario')))
  with check (public.eh_mestre() or (public.eh_dono(personagem_id) and public.pode_editar('inventario')));
create policy apagar on public.itens for delete to authenticated
  using (public.eh_mestre() or (public.eh_dono(personagem_id) and public.pode_editar('inventario')));

create policy mestre on public.monstros for all to authenticated
  using (public.eh_mestre()) with check (public.eh_mestre());

create policy ver on public.combates for select to authenticated using (public.eh_ativo());
create policy ver on public.participantes for select to authenticated using (public.eh_ativo());
create policy mestre_edita on public.participantes for update to authenticated
  using (public.eh_mestre() and public.combate_ativo(combate_id))
  with check (public.eh_mestre() and public.combate_ativo(combate_id));
create policy ver on public.eventos_combate for select to authenticated using (public.eh_ativo());
create policy mestre_registra on public.eventos_combate for insert to authenticated
  with check (public.eh_mestre() and public.combate_ativo(combate_id));

create policy ver on public.rolagens for select to authenticated
  using (public.eh_ativo() and (not privada or public.eh_mestre()));

-- ---------- SINCRONIZAÇÃO (Supabase Realtime) ------------------------
alter publication supabase_realtime add table
  public.perfis, public.personagens, public.permissoes_campos, public.campos_personalizados,
  public.valores_campos, public.itens, public.monstros, public.combates, public.participantes,
  public.eventos_combate, public.rolagens;

commit;
