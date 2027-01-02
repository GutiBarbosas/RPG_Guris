// 026: frutas novas, Logia, fruta repetida e golpe final com duas condições.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

let db, a, b;
const q = async (s, v) => (await db.query(s, v)).rows;
let n = 0;
const como = (id) => q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: id })]);
const novo = async (classe, mestre) => {
  const u = (await q('insert into auth.users(email) values ($1) returning id', [`fruta${++n}@t.dev`]))[0].id;
  await q('update public.perfis set ativo = true where id = $1', [u]);
  await como(u);
  const id = (await q('select public.criar_personagem() id'))[0].id;
  await q(`select public.montar_personagem($1,$2,'lunariano','destreza','forca','{"destreza":4,"constituicao":4}')`, [id, classe]);
  await como(mestre);
  return id;
};
before(async () => {
  db = new pg.Client({ host: '127.0.0.1', port: 54329, user: 'postgres', database: 'postgres' });
  await db.connect(); await db.query('begin');
  await q('delete from public.combates');
  let m = (await q("select id from public.perfis where papel='mestre' limit 1"))[0]?.id;
  if (!m) { m = (await q("insert into auth.users(email) values ('f@t.dev') returning id"))[0].id; await q("select public.promover_mestre('f@t.dev')"); }
  await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: m })]);
  await q('update public.personagens set fruta_id = null');
  a = await novo('atirador', m); b = await novo('combatente', m);
});
after(async () => { await db.query('rollback'); await db.end(); });

test('oito poderes por fruta nova e todos no nível 20', async () => {
  await q("select public.definir_fruta($1,'hyoka')", [a]);
  await q('select public.conceder_xp($1,14000)', [a]);
  const h = await q("select id from public.habilidades_de($1) where origem='fruta'", [a]);
  assert.equal(h.length, 8);
  assert.equal((await q("select count(*)::int n from public.habilidades where dono='ifrit'"))[0].n, 8);
});
test('fruta repetida pede confirmação', async () => {
  await q('savepoint s');
  await assert.rejects(q("select public.definir_fruta($1,'hyoka')", [b]), /Outra ficha/);
  await q('rollback to savepoint s');
  await q("select public.definir_fruta($1,'hyoka',false,true)", [b]);
});
test('golpe final congela e queima', async () => {
  const mon = (await q("select (public.gerar_monstro('Alvo',$1,'igual'))::text j", [a]))[0].j.replace(/"/g, '');
  const c = (await q("select public.iniciar_combate('T', array[$1]::uuid[], array[$2]::uuid[]) id", [a, mon]))[0].id;
  const p = await q('select * from public.participantes where combate_id=$1', [c]);
  const eu = p.find((x) => x.personagem_id), alvo = p.find((x) => !x.personagem_id);
  let cond = {};
  for (let i = 0; i < 30 && !cond.queimadura; i++) {
    await q('update public.combates set vez=$1, agiu=false, pendente=null where id=$2', [eu.id, c]);
    await q('update public.personagens set vigor_atual=vigor_max where id=$1', [a]);
    await q('update public.participantes set vida_atual=999, vida_max=999 where id=$1', [alvo.id]);
    await q("select public.agir($1,'habilidade',$2,'hyoka_20')", [eu.id, alvo.id]);
    cond = (await q('select public._efeitos(x) e from public.participantes x where id=$1', [alvo.id]))[0].e?.cond ?? {};
  }
  assert.ok(cond.queimadura && cond.imobilizacao, JSON.stringify(cond));
});
