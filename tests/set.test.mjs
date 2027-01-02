import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';
let gw, M, J, aliado, cap, combate;
async function conta(email, nome) {
  const c = createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const erro = async (q, re) => { const r = await q; assert.ok(r.error, 'deveria falhar'); assert.match(r.error.message, re); };
const q = async (s, a) => (await gw.banco.query(s, a)).rows;
const montar = (c, id, classe) => ok(c.rpc('montar_personagem', { p_id: id, p_classe: classe, p_raca: 'humano', p_attr_classe: 'destreza',
  p_attr_raca: 'constituicao', p_distribuicao: { forca: 2, destreza: 4, constituicao: 2 } }));
before(async () => {
  gw = await iniciar(54490, 54491);
  await q('truncate auth.users cascade');
  M = await conta('gm@s.dev', 'Mestre'); J = await conta('a@s.dev', 'Ana');
  await q(`select public.promover_mestre('gm@s.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).eq('id', J.id).select());
  aliado = await ok(J.rpc('criar_personagem')); await montar(J, aliado, 'agente');
  cap = await ok(M.rpc('criar_personagem', { p_dono: M.id })); await montar(M, cap, 'espadachim');
});
after(() => gw.parar());
const b = async () => (await q('select public._bonus(p) b from public.personagens p where id=$1', [aliado]))[0].b;
const nivel = (n) => ok(M.rpc('definir_nivel', { p_id: aliado, p_nivel: n }));
test('set do marinheiro: entrega, nível 1 sem bônus, faixas', async () => {
  const base = await b();
  await erro(J.rpc('entregar_set', { p_id: aliado }), /mestre/i);
  await q(`update public.personagens set classe_id='ninja' where id=$1`, [cap]);
  await erro(M.rpc('entregar_set', { p_id: cap }), /não há kit/);
  await ok(M.rpc('entregar_set', { p_id: aliado }));
  await erro(M.rpc('entregar_set', { p_id: aliado }), /já tem/);
  assert.equal((await b()).pv, base.pv);
  await nivel(2); assert.equal((await b()).pv, base.pv + 3);
  await erro(M.rpc('liberar_faixa', { p_id: aliado }), /nível 5/);
  for (const n of [5, 10, 15]) { await nivel(n); await ok(M.rpc('liberar_faixa', { p_id: aliado })); }
  const fim = await b(); await q('update public.itens set equipado=false where personagem_id=$1', [aliado]); Object.assign(base, await b()); await q('update public.itens set equipado=true where personagem_id=$1', [aliado]);
  assert.equal(fim.pv, base.pv + 4); assert.equal(fim.def, base.def + 3); assert.equal(fim.reducao, base.reducao + 3);
  assert.equal((await q('select count(*)::int n from public.itens where personagem_id=$1 and equipado', [aliado]))[0].n, 3);
});
