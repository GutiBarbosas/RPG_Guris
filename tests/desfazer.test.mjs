import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';
let gw, M, J, p1, combate;
async function conta(email, nome) {
  const c = createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const q = async (s, a) => (await gw.banco.query(s, a)).rows;
const foto = async () => JSON.stringify([
  await q('select nome, vida_atual from public.participantes order by nome'),
  await q('select vida_atual, vigor_atual from public.personagens'),
  await q('select vez, agiu, pendente, rodada, usos from public.combates where id = $1', [combate]),
]);
before(async () => {
  gw = await iniciar(54440, 54441);
  await q('truncate auth.users cascade'); await q('delete from public.combates'); await q('delete from public.monstros');
  M = await conta('gm@d.dev', 'Mestre'); J = await conta('a@d.dev', 'Ana');
  await q(`select public.promover_mestre('gm@d.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).eq('id', J.id).select());
  p1 = await ok(J.rpc('criar_personagem'));
  await ok(J.rpc('montar_personagem', { p_id: p1, p_classe: 'combatente', p_raca: 'humano', p_attr_classe: 'forca',
    p_attr_raca: 'constituicao', p_distribuicao: { forca: 4, destreza: 2, constituicao: 2 } }));
  const m = await ok(M.rpc('gerar_monstro', { p_nome: 'Capanga', p_personagem: p1, p_nivel: 'igual' }));
  combate = await ok(M.rpc('iniciar_combate', { p_nome: 'T', p_personagens: [p1], p_monstros: [m] }));
});
after(() => gw.parar());

test('desfazer volta o ataque e a reação, um passo de cada vez; só o mestre', async () => {
  const ps = await ok(M.from('participantes').select('*').eq('combate_id', combate));
  const mon = ps.find((p) => p.tipo === 'monstro'), pj = ps.find((p) => p.tipo === 'personagem');
  await ok(M.rpc('escolher_vez', { p_combate: combate, p_ator: mon.id }));
  const inicio = await foto();
  await ok(M.rpc('agir', { p_ator: mon.id, p_acao: 'atacar', p_alvo: pj.id }));
  const pendente = await foto();
  assert.notEqual(pendente, inicio);
  await ok(J.rpc('reagir', { p_combate: combate, p_reacao: 'defender' }));
  assert.ok((await J.rpc('desfazer_jogada', { p_combate: combate })).error);
  await ok(M.rpc('desfazer_jogada', { p_combate: combate }));
  assert.equal(await foto(), pendente);
  await ok(M.rpc('desfazer_jogada', { p_combate: combate }));
  assert.equal(await foto(), inicio);
  const ev = await ok(M.from('eventos_combate').select('texto').eq('combate_id', combate));
  assert.ok(ev.some((e) => e.texto.startsWith('↩')));
  assert.ok(!ev.some((e) => e.texto.startsWith('🎲')));
});
