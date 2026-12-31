-- 018: devolve ao ataque os bônus das armas com grau (perdidos na 013/014).
-- Rode depois da 017. Se rodar de novo a 012, 013 ou 014, rode 017 e 018 em seguida.
begin;
-- Arma lendária e de qualidade não somam com o grau: vale o maior.
do $m$
declare f text;
begin
  select pg_get_functiondef('public._vant(public.participantes,public.equipamentos,text)'::regprocedure) into f;
  if strpos(f, 'eq.bonus') = 0 then
    if strpos(f, $a$'arma_lendaria') then n := n + 1;$a$) = 0 or strpos(f, $a$'arma_lendaria') then n := n + 2;$a$) = 0
       or strpos(f, $a$'arma_de_qualidade') then n := n + 1;$a$) = 0 then raise exception '_vant() diferente do esperado.'; end if;
    f := replace(f, $a$'arma_lendaria') then n := n + 1;$a$, $a$'arma_lendaria') then n := n + greatest(0, 1 - public._j(eq.bonus,'acerto'));$a$);
    f := replace(f, $a$'arma_lendaria') then n := n + 2;$a$, $a$'arma_lendaria') then n := n + greatest(0, 2 - public._j(eq.bonus,'dano'));$a$);
    f := replace(f, $a$'arma_de_qualidade') then n := n + 1;$a$, $a$'arma_de_qualidade') then n := n + greatest(0, 1 - public._j(eq.bonus,'dano'));$a$);
    execute f;
  end if;
end $m$;
do $m$
declare f text; i int;
  de text[] := array['order by x.dano desc limit 1;', $a$v_bd := v_bd - public._j(fx,'ignora_def');$a$,
    $a$public._j(fx,'acerto') + public._vant(a, eq, 'acerto');$a$, $a$+ public._vant(a, eq, 'dano');$a$,
    'perform public._vant_acerto(a, t);'];
  para text[] := array[$a$order by x.dano + public._j(x.bonus,'dano') desc limit 1;$a$,
    $a$v_bd := v_bd - public._j(fx,'ignora_def') - public._j(eq.bonus,'ignora_def');$a$,
    $a$public._j(fx,'acerto') + public._vant(a, eq, 'acerto') + public._j(eq.bonus,'acerto');$a$,
    $a$+ public._vant(a, eq, 'dano') + public._j(eq.bonus,'dano');$a$,
    $a$perform public._vant_acerto(a, t);
        if d = 10 and a.personagem_id is not null then
          if eq.bonus ? 'condicao_critico' then perform public._cond(t, eq.bonus->>'condicao_critico'); end if;
          update public.personagens set vigor_atual = least(vigor_max, vigor_atual + public._j(eq.bonus,'vigor_critico'))
            where id = a.personagem_id;
        end if;$a$];
begin
  select pg_get_functiondef('public.agir(uuid,text,uuid,text,uuid)'::regprocedure) into f;
  if strpos(f, $a$eq.bonus,'ignora_def'$a$) = 0 then
    for i in 1..5 loop
      if strpos(f, de[i]) = 0 then raise exception 'agir() diferente do esperado (trecho %). Nada foi alterado.', i; end if;
      f := replace(f, de[i], para[i]);
    end loop;
    execute f;
  end if;
end $m$;
commit;
