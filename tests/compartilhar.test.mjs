// Compartilhar ficha: só o dono (ou o mestre) liga; os outros só leem o que foi compartilhado.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

let db, ana, bia, fa, fb;
const q = async (s, v) => (await db.query(s, v)).rows;
async function como(id) {
  await q('reset role');
  await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: id, role: 'authenticated' })]);
  await q('set role authenticated');
}
async function recusa(s, v, re) {
  await q('savepoint s');
  await assert.rejects(q(s, v), re);
  await q('rollback to savepoint s');
}
before(async () => {
  db = new pg.Client({ host: '127.0.0.1', port: 54329, user: 'postgres', database: 'postgres' });
  await db.connect();
  await db.query('begin');
  const conta = async (email) => (await q('insert into auth.users(email) values ($1) returning id', [email]))[0].id;
  ana = await conta('ana@c.dev'); bia = await conta('bia@c.dev');
  await q("update public.perfis set ativo = false where papel = 'jogador' and id <> all($1)", [[ana, bia]]);
  await q('update public.perfis set ativo = true where id = any($1)', [[ana, bia]]);
  await como(ana); fa = (await q('select public.criar_personagem() id'))[0].id;
  await como(bia); fb = (await q('select public.criar_personagem() id'))[0].id;
});
after(async () => { await db.query('rollback'); await db.end(); });

test('sem compartilhar, a outra jogadora não vê nada', async () => {
  await como(bia);
  assert.deepEqual(await q('select * from public.listar_fichas_compartilhadas()'), []);
  await recusa('select public.ver_ficha_compartilhada($1)', [fa], /não está compartilhada/);
  await recusa('insert into public.fichas_compartilhadas values ($1)', [fa], /row-level security/);
});

test('compartilhada: leitura sim, edição e ficha direta não', async () => {
  await como(ana); await q('insert into public.fichas_compartilhadas values ($1)', [fa]);
  await como(bia);
  assert.equal((await q('select * from public.listar_fichas_compartilhadas()')).length, 1);
  const d = (await q('select public.ver_ficha_compartilhada($1) j', [fa]))[0].j;
  assert.equal(d.ficha.nome, 'Novo personagem');
  assert.ok(!('dono_id' in d.ficha));
  assert.deepEqual(await q('select id from public.personagens where id = $1', [fa]), []);
  assert.deepEqual(await q("update public.personagens set nome = 'x' where id = $1 returning id", [fa]), []);
  await q('delete from public.fichas_compartilhadas where personagem_id = $1', [fa]);
  assert.equal((await q('select * from public.fichas_compartilhadas')).length, 1);
});

test('dono desliga e o acesso some', async () => {
  await como(ana); await q('delete from public.fichas_compartilhadas where personagem_id = $1', [fa]);
  await como(bia);
  await recusa('select public.ver_ficha_compartilhada($1)', [fa], /não está compartilhada/);
});
