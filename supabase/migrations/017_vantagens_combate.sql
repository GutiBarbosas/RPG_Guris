-- 017: vantagens em combate. Rode depois da 016. Se rodar de novo a 012, 013 ou 014, rode a 017 em seguida.
begin;
alter table public.vantagens_ficha add column if not exists usos_sessao text[] not null default '{}';

create or replace function public._armada(p_c uuid, p_part uuid, v text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select usos->>('v:' || p_part || ':' || v) = 'armada' from public.combates where id = p_c), false) $$;
create or replace function public._gastar(p_c uuid, p_part uuid, v text) returns void
language sql security definer set search_path = '' as $$
  update public.combates set usos = usos || jsonb_build_object('v:' || p_part || ':' || v, 'usada') where id = p_c $$;

-- Bônus de ataque e dano. eq é a arma usada ('desarmado' quando não há arma).
create or replace function public._vant(a public.participantes, eq public.equipamentos, k text) returns int
language plpgsql security definer set search_path = '' as $$
declare i uuid := a.personagem_id; c uuid := a.combate_id; n int := 0; arma boolean := eq.id is distinct from 'desarmado';
begin
  if i is null then return 0; end if;
  if k = 'acerto' then
    if arma and public._tem_vantagem(i,'arma_lendaria') then n := n + 1; end if;
    if eq.fogo and public._armada(c,a.id,'atirador_de_elite') then n := n + 2; end if;
    if eq.fogo and public._tem_vantagem(i,'um_olho_so') then n := n - 2; end if;
    if not arma and public._tem_vantagem(i,'preso_a_uma_arma') then n := n - 2; end if;
    if public._armada(c,a.id,'companheiro_de_batalha') then n := n + 2; end if;
  else
    if arma and public._tem_vantagem(i,'arma_lendaria') then n := n + 2;
    elsif arma and public._tem_vantagem(i,'arma_de_qualidade') then n := n + 1; end if;
    if not arma and public._tem_vantagem(i,'punhos_de_ferro') then n := n + 1; end if;
    if public._tem_vantagem(i,'furia_de_capitao') and exists (select 1 from public.participantes q
        where q.combate_id = c and q.tipo = a.tipo and q.id <> a.id and q.vida_atual = 0) then n := n + 2; end if;
    if public._armada(c,a.id,'golpe_assinatura') then n := n + 3; end if;
    if public._armada(c,a.id,'karate_dos_homens_peixe') then n := n + 2; end if;
  end if;
  return n;
end $$;

-- O que se gasta quando o golpe entra.
create or replace function public._vant_acerto(a public.participantes, t public.participantes) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select * from (values ('golpe_assinatura',null,null), ('municao_especial','queimadura',null),
      ('lamina_envenenada','envenenamento',null), ('arma_de_kairouseki','kairouseki',1), ('companheiro_de_batalha',null,null)) x(v, cond, turnos)
  loop
    if public._armada(a.combate_id, a.id, r.v) then
      if r.cond is not null then perform public._cond(t, r.cond, r.turnos::int); end if;
      perform public._gastar(a.combate_id, a.id, r.v);
    end if;
  end loop;
end $$;

-- Pele de aço e Vontade inquebrável agem sobre qualquer dano.
do $m$ begin
  if to_regprocedure('public._vida_base(public.participantes,integer)') is null then
    alter function public._vida(public.participantes, integer) rename to _vida_base;
  end if;
end $m$;
create or replace function public._vida(r public.participantes, p_delta int) returns void
language plpgsql security definer set search_path = '' as $$
declare d int := p_delta; atual int;
begin
  if d < 0 and r.personagem_id is not null then
    if public._armada(r.combate_id, r.id, 'pele_de_aco') then
      d := least(0, d + 5); perform public._gastar(r.combate_id, r.id, 'pele_de_aco');
      perform public._log(r.combate_id, format('%s: Pele de aço reduz o dano em até 5', r.nome));
    end if;
    select vida_atual into atual from public.personagens where id = r.personagem_id;
    if atual > 0 and atual + d <= 0 then
      update public.vantagens_ficha set usos_sessao = usos_sessao || 'vontade_inquebravel'::text
       where personagem_id = r.personagem_id and 'vontade_inquebravel' = any(aprovadas) and not 'vontade_inquebravel' = any(usos_sessao);
      if found then
        d := 1 - atual; perform public._log(r.combate_id, format('%s não cai: Vontade inquebrável', r.nome));
      end if;
    end if;
  end if;
  perform public._vida_base(r, d);
end $$;

create or replace function public.usar_vantagem(p_part uuid, p_v text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participantes; f public.vantagens_ficha; c public.combates; e jsonb; sessao boolean := p_v = 'segundo_ar';
begin
  select * into a from public.participantes where id = p_part;
  if not found or a.personagem_id is null or not (public.eh_mestre() or public.eh_dono(a.personagem_id)) then
    raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into c from public.combates where id = a.combate_id and status = 'ativo' for update;
  if not found then raise exception 'O combate não está ativo.'; end if;
  select * into f from public.vantagens_ficha where personagem_id = a.personagem_id;
  if not coalesce(p_v = any(f.aprovadas), false) then raise exception 'Vantagem não aprovada.'; end if;
  if p_v not in ('golpe_assinatura','municao_especial','lamina_envenenada','arma_de_kairouseki','companheiro_de_batalha','atirador_de_elite',
      'karate_dos_homens_peixe','pele_de_aco','prodigio_da_observacao','mestre_das_espadas','rokushiki_basico','segundo_ar','medico_de_campo') then
    raise exception 'Essa vantagem não se ativa aqui.'; end if;
  if c.usos ? ('v:' || a.id || ':' || p_v) or (sessao and p_v = any(f.usos_sessao)) then raise exception 'Já foi usada.'; end if;
  if a.vida_atual = 0 then raise exception 'Personagem inconsciente.'; end if;
  if p_v = 'prodigio_da_observacao' and not exists (select 1 from public.haki_personagem where personagem_id = a.personagem_id and haki_id = 'observacao') then
    raise exception 'Precisa do Haki da Observação.'; end if;
  if p_v = 'mestre_das_espadas' and (select count(*) from public.itens i join public.equipamentos x on x.id = i.equipamento_id
      where i.personagem_id = a.personagem_id and i.equipado and x.espaco = 'arma') < 2 then raise exception 'Precisa de duas armas equipadas.'; end if;
  update public.combates set usos = usos || jsonb_build_object('v:' || a.id || ':' || p_v,
    case when p_v in ('segundo_ar','medico_de_campo') then 'usada' else 'armada' end) where id = c.id;
  perform public._motor(true);
  if p_v = 'segundo_ar' then
    update public.personagens set vigor_atual = least(vigor_max, vigor_atual + vigor_max / 2) where id = a.personagem_id;
    update public.vantagens_ficha set usos_sessao = usos_sessao || p_v where personagem_id = a.personagem_id;
    update public.participantes set vigor_atual = q.vigor_atual from public.personagens q where participantes.id = a.id and q.id = a.personagem_id;
  elsif p_v = 'medico_de_campo' then
    e := public._efeitos(a) #- '{cond,sangramento}' #- '{cond,envenenamento}'; perform public._gravar_efeitos(a, e);
  end if;
  perform public._log(c.id, format('%s usa %s', a.nome, (select nome from public.vantagens where id = p_v)));
  perform public._motor(false);
end $$;

create or replace function public.nova_sessao() returns void
language plpgsql security definer set search_path = '' as $$
begin perform public.exigir_mestre(); update public.vantagens_ficha set usos_sessao = '{}' where true; end $$;

do $m$
declare f text; i int;
  de text[] := array[$a$+ public._valor(a,'acerto') + public._j(fx,'acerto');$a$, $a$+ case when d = 10 then 3 else 0 end;$a$,
    'perform public._vida(t, -v_dano);', $a$v_bd := v_bd - public._j(fx,'ignora_def');$a$, 'and v_rd >= 8 and not v_contra',
    'if not v_livre and not v_contra then update public.combates set agiu = true where id = c.id; end if;'];
  para text[] := array[$a$+ public._valor(a,'acerto') + public._j(fx,'acerto') + public._vant(a, eq, 'acerto');$a$,
    $a$+ case when d = 10 then 3 else 0 end + public._vant(a, eq, 'dano');$a$,
    'perform public._vida(t, -v_dano); perform public._vant_acerto(a, t);',
    $a$v_bd := v_bd - public._j(fx,'ignora_def');
      if v_reac = 'esquivar' and public._armada(c.id, t.id, 'prodigio_da_observacao') then
        v_bd := v_bd + 3; perform public._gastar(c.id, t.id, 'prodigio_da_observacao'); end if;$a$,
    $a$and v_rd >= 8 and not v_contra and not public._armada(c.id, a.id, 'rokushiki_basico')$a$,
    $a$if p_acao in ('atacar','habilidade') and t.id is distinct from a.id then
    if eq.fogo and public._armada(c.id,a.id,'atirador_de_elite') then perform public._gastar(c.id,a.id,'atirador_de_elite'); end if;
    if public._armada(c.id,a.id,'rokushiki_basico') then perform public._gastar(c.id,a.id,'rokushiki_basico'); end if;
  end if;
  if not v_livre and not v_contra then
    if p_acao = 'atacar' and public._armada(c.id,a.id,'mestre_das_espadas') then perform public._gastar(c.id,a.id,'mestre_das_espadas');
    else update public.combates set agiu = true where id = c.id; end if;
  end if;$a$];
begin
  select pg_get_functiondef('public.agir(uuid,text,uuid,text,uuid)'::regprocedure) into f;
  if strpos(f, '_vant(') = 0 then
    for i in 1..6 loop
      if strpos(f, de[i]) = 0 then raise exception 'agir() diferente do esperado (trecho %). Nada foi alterado.', i; end if;
      f := replace(f, de[i], para[i]);
    end loop;
    execute f;
  end if;
  select pg_get_functiondef('public.reagir(uuid,text)'::regprocedure) into f;
  if strpos(f, 'excesso_de_confianca') = 0 then
    if strpos(f, 'update public.combates set pendente = null') = 0 then raise exception 'reagir() diferente do esperado.'; end if;
    execute replace(f, 'update public.combates set pendente = null', $a$if p_reacao = 'defender' and c.rodada <= 1 and public._tem_vantagem(t.personagem_id,'excesso_de_confianca') then
    raise exception 'Excesso de confiança: não pode Defender no primeiro turno.'; end if;
  update public.combates set pendente = null$a$);
  end if;
end $m$;

-- Intervir: a esquiva do mestre como antes, ou Guarda-costas (1x por combate, defendendo).
create or replace function public.intervir(p_combate uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.combates; h public.participantes; t public.participantes; mestre boolean;
begin
  select * into c from public.combates where id = p_combate and status = 'ativo' for update;
  if not found or c.pendente is null or c.pendente->>'tipo' = 'contra' then raise exception 'Não há ataque para intervir.'; end if;
  select q.* into h from public.participantes q
   where q.combate_id = c.id and q.id <> (c.pendente->>'alvo')::uuid and q.id <> (c.pendente->>'ator')::uuid
     and public._pode_reagir(q) and (public.eh_mestre() or public.eh_dono(q.personagem_id))
     and ((exists (select 1 from public.esquiva_mestre z where z.personagem_id = q.personagem_id) and not coalesce(public._efeitos(q)->'cond','{}') ? 'imobilizacao')
       or (public._tem_vantagem(q.personagem_id,'guarda_costas') and not c.usos ? ('v:' || q.id || ':guarda_costas')))
   order by coalesce(c.usos->>('intervir:' || q.id) = c.rodada::text, false), q.nome limit 1;
  if h.id is null then raise exception 'Ninguém pode intervir agora.'; end if;
  mestre := exists (select 1 from public.esquiva_mestre z where z.personagem_id = h.personagem_id);
  if mestre and c.usos->>('intervir:' || h.id) = c.rodada::text then raise exception '% já interveio nesta rodada.', h.nome; end if;
  select * into t from public.participantes where id = (c.pendente->>'alvo')::uuid;
  update public.combates set pendente = pendente || jsonb_build_object('alvo', h.id),
    usos = usos || case when mestre then jsonb_build_object('intervir:' || h.id, c.rodada)
                        else jsonb_build_object('v:' || h.id || ':guarda_costas', 'usada') end where id = c.id;
  perform public._log(c.id, format('🛡 %s entra na frente de %s', h.nome, t.nome));
  return public.reagir(p_combate, case when mestre then 'esquivar' else 'defender' end);
end $$;

revoke execute on function public._armada(uuid,uuid,text), public._gastar(uuid,uuid,text), public._vant(public.participantes,public.equipamentos,text),
  public._vant_acerto(public.participantes,public.participantes), public._vida(public.participantes,int),
  public.usar_vantagem(uuid,text), public.nova_sessao() from public, anon, authenticated;
grant execute on function public.usar_vantagem(uuid,text), public.nova_sessao() to authenticated;
commit;
