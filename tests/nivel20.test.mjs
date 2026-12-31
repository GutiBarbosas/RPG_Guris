// Nível 20: XP, prêmios, pendências, Haki 5, poderes novos e volta de nível.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

let db, mestre, pid;
const q = async (s, v) => (await db.query(s, v)).rows;
const ficha = async () => (await q('select * from public.personagens where id=$1', [pid]))[0];
const habs = async () => (await q('select id from public.habilidades_de($1)', [pid])).map((r) => r.id);

before(async () => {
  db = new pg.Client({ host: '127.0.0.1', port: 54329, user: 'postgres', database: 'postgres' });
  await db.connect();
  await db.query('begin');
  mestre = (await q("select id from public.perfis where papel = 'mestre' limit 1"))[0]?.id;
  if (!mestre) {
    mestre = (await q("insert into auth.users(email) values ('n20@t.dev') returning id"))[0].id;
    await q("select public.promover_mestre('n20@t.dev')");
  }
  await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: mestre })]);
  pid = (await q('select public.criar_personagem() id'))[0].id;
  await q(`select public.montar_personagem($1,'combatente','humano','forca','constituicao','{"forca":4,"destreza":2,"constituicao":2}')`, [pid]);
});
after(async () => { await db.query('rollback'); await db.end(); });

test('nível 20 pela XP, com prêmios, pendências, técnicas e fruta', async () => {
  await q("select public.definir_fruta($1,'gomu')", [pid]);
  const antes = await ficha();
  await q('select public.conceder_xp($1,14000)', [pid]);
  const p = await ficha();
  assert.equal(p.nivel, 20);
  const m = (await q('select public._hp_mult() m'))[0].m;
  assert.equal(p.vida_max - antes.vida_max, (2 * 19 + 10) * m);
  assert.equal(p.defesa - antes.defesa, 2);
  const pend = (await q('select public.pendencias($1) j', [pid]))[0].j;
  assert.deepEqual(pend, { pericia: 3, atributo: 8, especializacao: 1, expertise: 2 });
  const h = await habs();
  for (const id of ['tecnica_3', 'tecnica_4', 'gomu_13', 'gomu_16', 'gomu_20']) assert.ok(h.includes(id), id);
});

test('Haki 5 e volta de nível', async () => {
  await q("select public.definir_haki($1,'armamento',5)", [pid]);
  await q("select public.definir_haki($1,'rei',5)", [pid]);
  assert.ok((await habs()).includes('haki_armamento_5'));
  await q('select public.definir_nivel($1,12)', [pid]);
  const k = await q('select haki_id, nivel from public.haki_personagem where personagem_id=$1 order by 1', [pid]);
  assert.deepEqual(k.map((x) => [x.haki_id, x.nivel]), [['armamento', 3], ['rei', 3]]);
  assert.ok(!(await habs()).includes('gomu_13'));
  await assert.rejects(q("select public.definir_haki($1,'armamento',4)", [pid]), /nível 13/);
});
