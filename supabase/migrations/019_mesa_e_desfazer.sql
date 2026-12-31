-- 019: boneco da cena ligado ao personagem e "desfazer última jogada" (mestre). Só acrescenta.
begin;
alter table public.cena_pecas add column if not exists quem text check (char_length(quem) <= 120);

create table if not exists public.diario_jogadas (
  id bigserial primary key, tx bigint not null, combate_id uuid not null,
  tabela text not null, op text not null, linha text not null, antes jsonb);
alter table public.diario_jogadas enable row level security;
revoke all on public.diario_jogadas from public, anon, authenticated;

create or replace function public._anotar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid; v jsonb;
begin
  if coalesce(current_setting('rpg.desfazendo', true), '') = '1' then return null; end if;
  if tg_table_name = 'combates' and tg_op = 'UPDATE' then
    if new.status = 'encerrado' then delete from public.diario_jogadas where combate_id = new.id; return null; end if;
  end if;
  select id into c from public.combates where status = 'ativo';
  if c is null then return null; end if;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(o.key, o.value) into v from jsonb_each(to_jsonb(old)) o
     where o.key not in ('versao','atualizado_em') and o.value is distinct from to_jsonb(new)->o.key;
    if v is null then return null; end if;
  elsif tg_op = 'DELETE' then v := to_jsonb(old);
  end if;
  insert into public.diario_jogadas (tx, combate_id, tabela, op, linha, antes)
  values (txid_current(), c, tg_table_name, tg_op,
          case when tg_op = 'DELETE' then to_jsonb(old)->>'id' else to_jsonb(new)->>'id' end, v);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['combates','participantes','personagens','itens','eventos_combate','rolagens'] loop
    execute format('drop trigger if exists zz_anotar on public.%I', t);
    execute format('create trigger zz_anotar after insert or update or delete on public.%I for each row execute function public._anotar()', t);
  end loop;
end $$;

create or replace function public.desfazer_jogada(p_combate uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_tx bigint; d record; cols text; v_marca bigint; v_texto text; v_msg text;
begin
  perform public.exigir_mestre();
  perform 1 from public.combates where id = p_combate and status = 'ativo' for update;
  if not found then raise exception 'Não há combate ativo.'; end if;
  select j.tx into v_tx from public.diario_jogadas j where j.combate_id = p_combate
   group by j.tx
   having bool_or(j.tabela in ('combates','eventos_combate','participantes'))
      and not bool_or(j.tabela = 'combates' and j.op = 'INSERT')
   order by max(j.id) desc limit 1;
  if v_tx is null then raise exception 'Não há jogada para desfazer.'; end if;
  select e.texto into v_texto from public.diario_jogadas j join public.eventos_combate e on e.id::text = j.linha
   where j.tx = v_tx and j.tabela = 'eventos_combate' and j.op = 'INSERT' and e.texto not like '🎲%' order by j.id desc limit 1;
  select coalesce(max(id), 0) into v_marca from public.eventos_combate;
  perform set_config('rpg.desfazendo', '1', true);
  perform public._motor(true);
  for d in select * from public.diario_jogadas where tx = v_tx order by id desc loop
    if d.tabela = 'rolagens' then
      if d.op = 'INSERT' then update public.rolagens set descricao = left(coalesce(descricao,''), 100) || ' (desfeita)' where id::text = d.linha; end if;
    elsif d.op = 'INSERT' then
      execute format('delete from public.%I where id::text = $1', d.tabela) using d.linha;
    elsif d.op = 'DELETE' then
      execute format('insert into public.%I overriding system value select * from jsonb_populate_record(null::public.%I, $1)', d.tabela, d.tabela) using d.antes;
    else
      select string_agg(quote_ident(a.attname), ',') into cols from pg_catalog.pg_attribute a
       where a.attrelid = ('public.' || d.tabela)::regclass and a.attnum > 0 and not a.attisdropped
         and a.attgenerated = '' and d.antes ? a.attname;
      if cols is not null then
        execute format('update public.%I t set (%s) = row(%s) where t.id::text = $2', d.tabela, cols,
          (select string_agg('(jsonb_populate_record(t, $1)).' || x, ',') from unnest(string_to_array(cols, ',')) x))
          using d.antes, d.linha;
      end if;
    end if;
  end loop;
  delete from public.eventos_combate where id > v_marca and combate_id = p_combate;
  delete from public.diario_jogadas where tx = v_tx;
  v_msg := '↩ Jogada desfeita pelo mestre' || coalesce(': ' || v_texto, '');
  perform public._log(p_combate, v_msg);
  perform public._motor(false);
  perform set_config('rpg.desfazendo', '', true);
  return v_msg;
end $$;
revoke all on function public._anotar() from public, anon, authenticated;
revoke all on function public.desfazer_jogada(uuid) from public, anon;
grant execute on function public.desfazer_jogada(uuid) to authenticated;
commit;
