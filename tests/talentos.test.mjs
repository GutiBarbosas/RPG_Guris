// 027: árvore de talentos.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';

let gw, M, J, pj, combate, mon, eu;
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const sql = async (q, v) => (await gw.banco.query(q, v)).rows;
async function conta(email, nome) {
  const c = createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
before(async () => {
  gw = await iniciar(54460, 54461);
  await gw.banco.query('truncate auth.users cascade');
  await gw.banco.query('delete from public.combates'); await gw.banco.query('delete from public.monstros');
  M = await conta('gm@g.dev', 'Mestre'); J = await conta('a@g.dev', 'Ana');
  await sql("select public.promover_mestre('gm@g.dev')");
  await ok(M.from('perfis').update({ ativo: true }).eq('id', J.id).select());
  pj = await ok(J.rpc('criar_personagem'));
  await ok(J.rpc('montar_personagem', { p_id: pj, p_classe: 'atirador', p_raca: 'lunariano', p_attr_classe: 'destreza',
    p_attr_raca: 'forca', p_distribuicao: { destreza: 4, constituicao: 4 } }));
  mon = await ok(M.rpc('gerar_monstro', { p_nome: 'Alvo', p_personagem: pj, p_nivel: 'igual' }));
});
after(async () => { await gw.banco.query('delete from public.combates'); await gw.banco.query('delete from public.monstros'); await gw.parar(); });
const gastar = (l) => J.rpc('gastar_talentos', { p_id: pj, p_lista: l });
const ficha = async () => (await sql('select * from public.personagens where id=$1', [pj]))[0];

test('gasta, trava, soma bônus, libera golpe e devolve ao perder nível', async () => {
  assert.ok((await gastar(['muralha_0'])).error, 'nível 1 não tem ponto');
  await ok(M.rpc('conceder_xp', { p_id: pj, p_xp: 8400 })); // nível 15
  const antes = await ficha();
  assert.ok((await gastar(['muralha_1'])).error, 'pai incompleto');
  assert.ok((await gastar(['espadachim_0'])).error, 'outra classe');
  await ok(gastar(['muralha_0', 'muralha_0', 'muralha_0']));
  assert.equal((await ficha()).vida_max > antes.vida_max, true);
  await ok(gastar(['atirador_0', 'atirador_0', 'atirador_0', 'atirador_1', 'atirador_1', 'atirador_3', 'atirador_5', 'atirador_5', 'atirador_8']));
  const h = await ok(J.rpc('habilidades_de', { p_id: pj }));
  assert.ok(h.some((x) => x.id === 'talento_atirador_8'));
  assert.ok((await J.rpc('zerar_talentos', { p_id: pj })).error);
  await ok(M.rpc('definir_nivel', { p_id: pj, p_nivel: 10 }));
  assert.equal((await sql('select * from public.talentos_personagem')).length, 0);
  assert.equal((await sql(`select count(*)::int n from public.talentos`))[0].n, 200);
});
