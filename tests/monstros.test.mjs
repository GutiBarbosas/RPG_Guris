// Fichas de monstros geradas, rolagens no log e ataque pela ficha.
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
const erro = async (q, re) => { const r = await q; assert.ok(r.error, 'deveria falhar'); assert.match(r.error.message, re); };
const eventos = () => ok(J.from('eventos_combate').select('texto').eq('combate_id', combate));

before(async () => {
  gw = await iniciar(54430, 54431);
  await gw.banco.query('truncate auth.users cascade');
  await gw.banco.query('delete from public.combates'); await gw.banco.query('delete from public.monstros');
  M = await conta('gm@m.dev', 'Mestre'); J = await conta('a@m.dev', 'Ana');
  await gw.banco.query(`select public.promover_mestre('gm@m.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).eq('id', J.id).select());
  p1 = await ok(J.rpc('criar_personagem'));
  await ok(J.rpc('montar_personagem', { p_id: p1, p_classe: 'combatente', p_raca: 'humano', p_attr_classe: 'forca',
    p_attr_raca: 'constituicao', p_distribuicao: { forca: 4, destreza: 2, constituicao: 2 } }));
});
after(() => gw.parar());

test('os seis níveis geram fichas em ordem crescente; só o mestre gera', async () => {
  const fichas = [];
  for (const n of ['muito_fraco', 'fraco', 'igual', 'forte', 'muito_forte', 'impossivel']) {
    const id = await ok(M.rpc('gerar_monstro', { p_nome: n, p_personagem: p1, p_nivel: n }));
    fichas.push(await ok(M.from('monstros').select('*').eq('id', id).single()));
  }
  for (const k of ['vida_max', 'defesa', 'bonus_ataque', 'dano_base']) {
    for (let i = 1; i < fichas.length; i++) assert.ok(fichas[i][k] >= fichas[i - 1][k], `${k} no nível ${i}`);
  }
  assert.ok(fichas[5].vida_max > fichas[0].vida_max && fichas[5].defesa > fichas[0].defesa);
  const p = await ok(M.from('personagens').select('*').eq('id', p1).single());
  assert.deepEqual([fichas[2].vida_max, fichas[2].defesa], [p.vida_max, p.defesa]);
  await erro(J.rpc('gerar_monstro', { p_nome: 'x', p_personagem: p1, p_nivel: 'igual' }), /mestre/);
  await erro(M.rpc('gerar_monstro', { p_nome: 'x', p_personagem: p1, p_nivel: 'x' }), /inválido/);
});

test('rolagem pública aparece no log do jogador; secreta não', async () => {
  const [m] = await ok(M.from('monstros').select('id').eq('nome', 'igual'));
  combate = await ok(M.rpc('iniciar_combate', { p_nome: 'T', p_personagens: [p1], p_monstros: [m.id] }));
  await ok(M.rpc('rolar_monstro', { p_monstro: m.id, p_teste: 'ataque' }));
  await ok(M.rpc('rolar_monstro', { p_monstro: m.id, p_teste: 'resistencia', p_secreta: true }));
  const t = (await eventos()).map((e) => e.texto).filter((x) => x.startsWith('🎲'));
  assert.equal(t.length, 1); assert.match(t[0], /igual · Teste de ataque: D10 \[\d+\]/);
  await erro(J.rpc('rolar_monstro', { p_monstro: m.id, p_teste: 'ataque' }), /mestre/);
});

test('ataque pela ficha: respeita o turno, gera dado e log', async () => {
  const ps = await ok(M.from('participantes').select('*').eq('combate_id', combate));
  const mon = ps.find((p) => p.tipo === 'monstro'), pj = ps.find((p) => p.tipo === 'personagem');
  await gw.banco.query('update public.combates set vez = $1, agiu = false where id = $2', [mon.id, combate]);
  await erro(J.rpc('atacar_com_monstro', { p_ator: mon.id, p_alvo: pj.id }), /mestre/);
  const r = await ok(M.rpc('atacar_com_monstro', { p_ator: mon.id, p_alvo: pj.id }));
  assert.equal(r.pendente, true);
  await erro(M.rpc('agir', { p_ator: mon.id, p_acao: 'atacar', p_alvo: pj.id }), /reação/);
  await erro(J.rpc('proximo_turno', { p_combate: combate }), /reação/);
  await erro(J.rpc('reagir', { p_combate: combate, p_reacao: 'x' }), /inválida/);
  const msg = await ok(J.rpc('reagir', { p_combate: combate, p_reacao: 'defender' }));
  assert.match(msg, /ataca.*×/);
  await erro(J.rpc('reagir', { p_combate: combate, p_reacao: 'defender' }), /esperando/);
  await erro(J.rpc('escolher_vez', { p_combate: combate, p_ator: pj.id }), /mestre/);
  await erro(J.rpc('atacar_com_monstro', { p_ator: mon.id, p_alvo: pj.id }), /mestre/);
  assert.ok((await eventos()).some((e) => /🎲 .*Ataque contra/.test(e.texto)));
  await erro(M.rpc('atacar_com_monstro', { p_ator: mon.id, p_alvo: pj.id }), /já foi usada/);
});
