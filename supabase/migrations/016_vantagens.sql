-- 016: vantagens e desvantagens (etapa 1: escolha, aprovação e efeitos fixos).
-- Rode depois da 015. Pode rodar mais de uma vez. Se rodar de novo a 008, 009 ou 010, rode a 016 em seguida.
begin;
create table if not exists public.vantagens (
  id text primary key, nome text not null, pontos int not null, desvantagem boolean not null,
  categoria text not null, efeito text not null, exige_fruta boolean not null, bonus jsonb not null default '{}');
insert into public.vantagens values
('genio_da_akuma_no_mi','Gênio da Akuma no Mi',3,false,'Lendário','Precisa ter fruta: habilidades dela custam 1 de Vigor a menos (mínimo 1).',true,'{}'),
('alma_de_conquistador','Alma de conquistador',3,false,'Lendário','Quando tiver o Haki do Rei: o alvo tem -2 para resistir a ele.',false,'{}'),
('prodigio_do_haki','Prodígio do Haki',2,false,'Prodígio','Domínio 2 no nível 4 e domínio 3 no nível 6 (um nível antes).',false,'{}'),
('prodigio_do_armamento','Prodígio do Armamento',2,false,'Prodígio','Armamento custa 1 de Vigor a menos (mínimo 1).',false,'{}'),
('prodigio_da_observacao','Prodígio da Observação',2,false,'Prodígio','1x por combate com Observação: +3 para Desviar.',false,'{}'),
('aluno_da_propria_fruta','Aluno da própria fruta',2,false,'Prodígio','Poderes da fruta um nível antes: 2, 4, 6 e 9.',true,'{}'),
('uso_criativo_da_fruta','Uso criativo da fruta',1,false,'Prodígio','1x por combate, inventa um uso novo do poder; o mestre decide o efeito.',true,'{}'),
('arma_lendaria','Arma lendária',3,false,'Lendário','Uma das grandes lâminas: +1 no ataque e +2 de dano. Atrai cobiça.',false,'{}'),
('arma_de_qualidade','Arma de qualidade',2,false,'Arma','+1 de dano com a arma escolhida.',false,'{}'),
('arma_de_kairouseki','Arma de Kairouseki',2,false,'Arma','1x por combate, o golpe anula a fruta do alvo até o próximo turno.',false,'{}'),
('municao_especial','Munição especial',1,false,'Arma','1x por combate, o tiro causa Queimadura.',false,'{}'),
('lamina_envenenada','Lâmina envenenada',2,false,'Arma','1x por combate, o golpe causa Envenenamento.',false,'{}'),
('mestre_das_espadas','Mestre das espadas',2,false,'Ataque','Com duas ou mais lâminas, 1x por combate ataca duas vezes.',false,'{}'),
('punhos_de_ferro','Punhos de ferro',1,false,'Ataque','+1 de dano desarmado.',false,'{}'),
('atirador_de_elite','Atirador de elite',1,false,'Ataque','+2 no primeiro tiro do combate.',false,'{}'),
('golpe_assinatura','Golpe assinatura',2,false,'Ataque','Batize um golpe: +3 de dano, 1x por combate.',false,'{}'),
('furia_de_capitao','Fúria de capitão',1,false,'Ataque','+2 de dano com um aliado caído.',false,'{}'),
('pele_de_aco','Pele de aço',2,false,'Defesa','1x por combate, reduz um golpe em 5.',false,'{}'),
('corpo_resistente','Corpo resistente',1,false,'Defesa','+4 de vida máxima.',false,'{"pv": 4}'),
('reflexos_de_batalha','Reflexos de batalha',1,false,'Defesa','+2 na iniciativa.',false,'{"iniciativa": 2}'),
('guarda_costas','Guarda-costas',1,false,'Defesa','+2 ao defender depois de proteger um aliado.',false,'{}'),
('vontade_inquebravel','Vontade inquebrável',2,false,'Defesa','1x por sessão, fica com 1 de vida em vez de cair.',false,'{}'),
('folego_de_monstro','Fôlego de monstro',1,false,'Recurso','+2 de Vigor máximo.',false,'{"vigor": 2}'),
('segundo_ar','Segundo ar',2,false,'Recurso','1x por sessão, recupera metade do Vigor.',false,'{}'),
('medico_de_campo','Médico de campo',1,false,'Recurso','1x por combate, remove Sangramento ou Envenenamento.',false,'{}'),
('rokushiki_basico','Rokushiki básico',2,false,'Técnica','1x por combate, deslocamento instantâneo: não sofre contra-ataque.',false,'{}'),
('karate_dos_homens_peixe','Karatê dos Homens-Peixe',2,false,'Técnica','+2 de dano lutando na água ou perto dela.',false,'{}'),
('sorte_do_d','Sorte do D.',2,false,'Destino','1x por sessão, rola de novo um dado.',false,'{}'),
('companheiro_de_batalha','Companheiro de batalha',2,false,'Destino','Um animal ou parceiro ajuda: +2 em um ataque por combate.',false,'{}'),
('haki_teimoso','Haki teimoso',2,true,'Prodígio','Domínio 2 e 3 do Haki chegam um nível depois.',false,'{}'),
('haki_que_esgota','Haki que esgota',1,true,'Prodígio','Usar Haki custa 1 de Vigor a mais.',false,'{}'),
('corpo_em_conflito_com_a_fruta','Corpo em conflito com a fruta',1,true,'Prodígio','Habilidades da fruta custam 1 de Vigor a mais.',true,'{}'),
('recompensa_alta','Recompensa alta',2,true,'Mundo','Caçadores e Marinheiros miram você primeiro.',false,'{}'),
('inimigo_jurado','Inimigo jurado',2,true,'Mundo','Um rival forte pode aparecer no meio de uma luta.',false,'{}'),
('marcado_pela_marinha','Marcado pela Marinha',1,true,'Mundo','Reforços inimigos chegam uma rodada antes.',false,'{}'),
('pirata_sem_fama','Pirata sem fama',1,true,'Mundo','Inimigos não recuam diante de você.',false,'{}'),
('pavio_curto','Pavio curto',1,true,'Mente','Provocado, precisa testar Sabedoria ou atacar quem provocou.',false,'{}'),
('codigo_de_honra','Código de honra',1,true,'Mente','Não ataca quem está caído ou de costas.',false,'{}'),
('nunca_recua','Nunca recua',2,true,'Mente','Não pode fugir enquanto um inimigo estiver de pé.',false,'{}'),
('excesso_de_confianca','Excesso de confiança',1,true,'Mente','Não pode Defender no primeiro turno.',false,'{}'),
('coracao_mole','Coração mole',1,true,'Mente','-2 para atacar quem pede misericórdia.',false,'{}'),
('fraqueza_por_um_rosto_bonito','Fraqueza por um rosto bonito',1,true,'Mente','-2 para atacar quem tenta te seduzir.',false,'{}'),
('medo_de_criaturas_do_mar','Medo de criaturas do mar',1,true,'Mente','-2 contra Reis dos Mares e feras marinhas.',false,'{}'),
('protetor_obsessivo','Protetor obsessivo',1,true,'Mente','Aliado caído: precisa ir até ele antes de atacar.',false,'{}'),
('ferida_antiga','Ferida antiga',2,true,'Corpo','-4 de vida máxima.',false,'{"pv": -4}'),
('pouco_folego','Pouco fôlego',2,true,'Corpo','-2 de Vigor máximo.',false,'{"vigor": -2}'),
('lento_no_saque','Lento no saque',1,true,'Corpo','-2 na iniciativa.',false,'{"iniciativa": -2}'),
('um_olho_so','Um olho só',1,true,'Corpo','-2 em ataques à distância.',false,'{}'),
('nao_sabe_nadar','Não sabe nadar',1,true,'Corpo','Na água, -4 de defesa. Não vale para quem tem Akuma no Mi.',false,'{}'),
('sangue_que_nao_estanca','Sangue que não estanca',1,true,'Corpo','Sangramento dura 1 turno a mais.',false,'{}'),
('corpo_fragil_a_veneno','Corpo frágil a veneno',1,true,'Corpo','Envenenamento causa 1 de dano a mais.',false,'{}'),
('atordoa_facil','Atordoa fácil',1,true,'Corpo','-2 para resistir a Atordoamento.',false,'{}'),
('preso_a_uma_arma','Preso a uma arma',1,true,'Arma','Sem sua arma, -2 nos ataques.',false,'{}'),
('arma_cobicada','Arma cobiçada',1,true,'Arma','Inimigos tentam tomar sua arma.',false,'{}'),
('arma_desgastada','Arma desgastada',1,true,'Arma','No 1 natural, a arma falha no próximo turno.',false,'{}'),
('fruta_instavel','Fruta instável',2,true,'Arma','Só com Akuma no Mi: no 1 natural, perde 2 de Vigor.',true,'{}'),
('divida_de_sangue','Dívida de sangue',1,true,'Destino','1x por sessão, o mestre cria uma complicação na luta.',false,'{}'),
('mare_de_azar','Maré de azar',2,true,'Destino','1x por sessão, o mestre manda você rolar de novo um acerto.',false,'{}')
on conflict (id) do nothing;
create table if not exists public.vantagens_ficha (
  personagem_id uuid primary key references public.personagens(id) on delete cascade,
  pedido text[] not null default '{}', aprovadas text[] not null default '{}');
alter table public.vantagens enable row level security;
alter table public.vantagens_ficha enable row level security;
revoke all on public.vantagens, public.vantagens_ficha from anon, authenticated;
grant select on public.vantagens, public.vantagens_ficha to authenticated;
drop policy if exists ver on public.vantagens;
create policy ver on public.vantagens for select to authenticated using (public.eh_ativo());
drop policy if exists ver on public.vantagens_ficha;
create policy ver on public.vantagens_ficha for select to authenticated using (public.eh_mestre() or public.eh_dono(personagem_id));

create or replace function public._tem_vantagem(p_id uuid, v text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vantagens_ficha where personagem_id = p_id and v = any(aprovadas)) $$;

create or replace function public._validar_vantagens(p public.personagens, ids text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare gasto int; volta int; qd int; lend int; total int;
begin
  select coalesce(sum(pontos) filter (where not desvantagem),0), coalesce(sum(pontos) filter (where desvantagem),0),
         count(*) filter (where desvantagem), count(*) filter (where categoria = 'Lendário'), count(*)
    into gasto, volta, qd, lend, total from public.vantagens where id = any(ids);
  if total <> cardinality(ids) then raise exception 'Lista inválida ou repetida.'; end if;
  if qd > 4 then raise exception 'Máximo de 4 desvantagens.'; end if;
  if lend > 1 then raise exception 'Só 1 item Lendário.'; end if;
  if gasto > 4 + least(volta, 4) then raise exception 'Pontos insuficientes.'; end if;
  if ids @> array['prodigio_do_haki','haki_teimoso'] or ids @> array['genio_da_akuma_no_mi','corpo_em_conflito_com_a_fruta']
     or ids @> array['prodigio_do_armamento','haki_que_esgota'] then raise exception 'Há duas escolhas que se anulam.'; end if;
  if p.fruta_id is null and exists (select 1 from public.vantagens where id = any(ids) and exige_fruta) then
    raise exception 'Escolha de fruta: só depois que o mestre conceder a Akuma no Mi.'; end if;
  if p.fruta_id is not null and 'nao_sabe_nadar' = any(ids) then raise exception 'Não sabe nadar não vale para quem tem Akuma no Mi.'; end if;
end $$;

create or replace function public.salvar_vantagens(p_id uuid, p_ids text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.personagens;
begin
  p := public._exigir_dono(p_id); perform public._exigir_d10(p);
  perform public._validar_vantagens(p, coalesce(p_ids,'{}'));
  insert into public.vantagens_ficha (personagem_id, pedido) values (p_id, coalesce(p_ids,'{}'))
    on conflict (personagem_id) do update set pedido = excluded.pedido;
end $$;

create or replace function public.aprovar_vantagens(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.personagens; v text[];
begin
  perform public.exigir_mestre(); p := public._exigir_dono(p_id);
  select pedido into v from public.vantagens_ficha where personagem_id = p_id;
  if v is null then raise exception 'Nada para aprovar.'; end if;
  perform public._validar_vantagens(p, v);
  update public.vantagens_ficha set aprovadas = v where personagem_id = p_id;
  -- Haki volta ao domínio que o nível permite com as novas escolhas.
  update public.haki_personagem k set nivel = least(k.nivel,
      1 + greatest(0, p.nivel - public._haki_ajuste(p_id) - t.nivel_minimo) / 2)
    from public.haki_tipos t where k.personagem_id = p_id and t.id = k.haki_id;
  perform public._motor(true); perform public._tocar(p_id); perform public._motor(false);
end $$;

-- Prodígio adianta o domínio 2 e 3 do Haki em um nível; Haki teimoso atrasa.
create or replace function public._haki_ajuste(p_id uuid) returns int language sql stable security definer set search_path = '' as $$
  select case when public._tem_vantagem(p_id,'prodigio_do_haki') then -1
              when public._tem_vantagem(p_id,'haki_teimoso') then 1 else 0 end $$;

do $m$
declare f text;
begin
  select pg_get_functiondef('public.definir_haki(uuid,text,int,boolean)'::regprocedure) into f;
  if strpos(f,'_haki_ajuste') = 0 then
    if strpos(f,'t.nivel_minimo + 2 * (p_nivel - 1) then') = 0 then raise exception 'definir_haki diferente do esperado.'; end if;
    execute replace(f,'t.nivel_minimo + 2 * (p_nivel - 1) then',
      't.nivel_minimo + 2 * (p_nivel - 1) + (case when p_nivel > 1 then public._haki_ajuste(p_id) else 0 end) then');
  end if;
  select pg_get_functiondef('public.definir_nivel(uuid,int)'::regprocedure) into f;
  if strpos(f,'_haki_ajuste') = 0 then
    if strpos(f,'(n - t.nivel_minimo) / 2') = 0 then raise exception 'definir_nivel diferente do esperado.'; end if;
    execute replace(f,'(n - t.nivel_minimo) / 2','greatest(0, n - public._haki_ajuste(p_id) - t.nivel_minimo) / 2');
  end if;
  -- As funções originais ficam com o sufixo _base e ganham uma camada por cima.
  if to_regprocedure('public._habilidades_base(public.personagens)') is null then
    alter function public._habilidades(public.personagens) rename to _habilidades_base;
  end if;
  if to_regprocedure('public._bonus_base(public.personagens)') is null then
    alter function public._bonus(public.personagens) rename to _bonus_base;
  end if;
end $m$;

create or replace function public._habilidades(p public.personagens) returns setof public.habilidades
language sql stable security definer set search_path = '' as $$
  with h as (
    select * from public._habilidades_base(p) where origem <> 'fruta'
    union all
    select * from public._habilidades_base(jsonb_populate_record(p, jsonb_build_object('nivel',
      p.nivel + case when public._tem_vantagem(p.id,'aluno_da_propria_fruta') then 1 else 0 end))) where origem = 'fruta'),
  d as (select h.*,
    case when h.origem = 'fruta' then public._tem_vantagem(p.id,'corpo_em_conflito_com_a_fruta')::int - public._tem_vantagem(p.id,'genio_da_akuma_no_mi')::int
         when h.origem = 'haki' then public._tem_vantagem(p.id,'haki_que_esgota')::int
              - (h.dono = 'armamento' and public._tem_vantagem(p.id,'prodigio_do_armamento'))::int
         else 0 end as delta from h)
  select (jsonb_populate_record(null::public.habilidades, to_jsonb(d) || jsonb_build_object('vigor',
    case when d.vigor > 0 then greatest(1, d.vigor + d.delta) else 0 end))).* from d
$$;

create or replace function public._bonus(p public.personagens) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select public._bonus_base(p) as j)
  select b.j || (select jsonb_object_agg(k, public._j(b.j,k) + coalesce((select sum(public._j(v.bonus,k)) from public.vantagens v
      where public._tem_vantagem(p.id, v.id)),0)) from unnest(array['pv','vigor','iniciativa']) k)
  from b
$$;

revoke execute on function public._tem_vantagem(uuid,text), public._validar_vantagens(public.personagens,text[]), public._haki_ajuste(uuid),
  public._habilidades(public.personagens), public._bonus(public.personagens), public.salvar_vantagens(uuid,text[]), public.aprovar_vantagens(uuid) from public, anon, authenticated;
grant execute on function public.salvar_vantagens(uuid,text[]), public.aprovar_vantagens(uuid) to authenticated;
do $p$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='vantagens_ficha') then
    alter publication supabase_realtime add table public.vantagens_ficha; end if;
end $p$;
commit;
