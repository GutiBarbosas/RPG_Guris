// Golpes, encontro contra o grupo, recompensa, sussurros e aparência do log.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';
import { classeEvento } from '../public/js/combates/log.js';

let gw, M, J1, J2, p1, p2, combate;
async function conta(email, nome) {
  const c = createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const erro = async (q, re) => { const r = await q; assert.ok(r.error, 'deveria falhar'); if (re) assert.match(r.error.message, re); };
const sql = (q, v) => gw.banco.query(q, v);
const partes = () => ok(M.from('participantes').select('*').eq('combate_id', combate));
const textos = async () => (await ok(J1.from('eventos_combate').select('texto').eq('combate_id', combate).order('id'))).map((e) => e.texto);

before(async () => {
  gw = await iniciar(54440, 54441);
  await sql('truncate auth.users cascade'); await sql('delete from public.combates'); await sql('delete from public.monstros');
  M = await conta('gm@x.dev', 'Mestre'); J1 = await conta('a@x.dev', 'Ana'); J2 = await conta('b@x.dev', 'Beto');
  await sql(`select public.promover_mestre('gm@x.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).in('id', [J1.id, J2.id]).select());
  p1 = await ok(J1.rpc('criar_personagem')); p2 = await ok(J2.rpc('criar_personagem'));
  for (const [c, id] of [[J1, p1], [J2, p2]]) await ok(c.rpc('montar_personagem', { p_id: id, p_classe: 'combatente', p_raca: 'humano',
    p_attr_classe: 'forca', p_attr_raca: 'constituicao', p_distribuicao: { forca: 4, destreza: 2, constituicao: 2 } }));
});
after(() => gw.parar());

test('encontro: cria o combate com chefe e capangas; só o mestre', async () => {
  await erro(J1.rpc('gerar_encontro', { p_nome: 'X', p_nivel: 'igual' }), /mestre/);
  const r = await ok(M.rpc('gerar_encontro', { p_nome: 'Morgan', p_nivel: 'igual' }));
  assert.deepEqual([r.jogadores, r.capangas], [2, 1]);
  combate = (await ok(M.from('combates').select('id').eq('status', 'ativo').single())).id;
  assert.deepEqual((await partes()).filter((p) => p.tipo === 'monstro').map((p) => p.nome).sort(), ['Capanga de Morgan', 'Morgan']);
  assert.equal((await ok(M.from('monstros').select('id'))).length, 2);
});

test('golpes: área atinge todos, recarrega e aplica condição', async () => {
  const boss = (await partes()).find((p) => p.nome === 'Morgan');
  const herois = (await partes()).filter((p) => p.tipo === 'personagem');
  await ok(M.from('monstros').update({ golpes: ['area', 'queimar', 'forte'], bonus_ataque: 15 }).eq('id', boss.monstro_id).select());
  await erro(M.from('monstros').update({ golpes: ['voar'] }).eq('id', boss.monstro_id), /golpes_validos/);
  const vez = () => sql('update public.combates set vez=$1, agiu=false where id=$2', [boss.id, combate]);
  const usar = (g, alvo = herois[0].id) => M.rpc('atacar_com_monstro', { p_ator: boss.id, p_alvo: alvo, p_golpe: g });
  await sql('update public.combates set rodada=1 where id=$1', [combate]); await vez();
  await erro(usar('sangrar'), /não tem esse golpe/);
  const r = await ok(usar('area'));
  assert.equal(r.mensagem.split(' · ').length, 2);
  await erro(usar(null), /já foi usada/);
  await sql('update public.combates set rodada=2 where id=$1', [combate]); await vez();
  await erro(usar('forte'), /recarregando/);
  await sql('update public.combates set rodada=3 where id=$1', [combate]);
  // bônus 15 acerta tudo menos o 1 natural: repete até acertar
  let msg = '';
  for (let i = 0, rodada = 3; i < 8 && !/de dano$/.test(msg); i++, rodada += 2) {
    await sql('update public.combates set rodada=$1 where id=$2', [rodada, combate]); await vez();
    await sql('update public.personagens set vida_atual=vida_max');
    await ok(usar('queimar'));
    msg = await ok(M.rpc('reagir', { p_combate: combate, p_reacao: 'esquivar' }));
  }
  const alvo = await ok(M.from('personagens').select('efeitos').eq('id', herois[0].personagem_id).single());
  assert.ok(alvo.efeitos.cond.queimadura, msg);
  assert.ok((await textos()).some((t) => t.startsWith('✨ Morgan usa')));
  const m = (await partes()).find((p) => p.id === boss.id);
  assert.ok(!m.efeitos.buff?.golpe, 'bônus do golpe não fica no monstro');
});

test('sussurro: só o dono e o mestre leem', async () => {
  await ok(M.from('recados').insert({ personagem_id: p1, texto: 'segredo' }).select());
  assert.equal((await ok(J1.from('recados').select('*'))).length, 1);
  assert.equal((await ok(J2.from('recados').select('*'))).length, 0);
  await erro(J1.from('recados').insert({ personagem_id: p2, texto: 'x' }), /row-level/);
});

test('recompensa: aplica uma vez, para quem foi escolhido, e encerra', async () => {
  const premio = { p_combate: combate, p_personagens: [p1], p_xp: 150, p_dinheiro: 500, p_equipamento: 'carne' };
  await erro(J1.rpc('encerrar_com_recompensa', premio), /mestre/);
  await erro(M.rpc('encerrar_com_recompensa', { ...premio, p_personagens: [] }), /quem recebe/);
  await ok(M.rpc('encerrar_com_recompensa', premio));
  const [a, b] = await Promise.all([p1, p2].map((id) => ok(M.from('personagens').select('*').eq('id', id).single())));
  assert.deepEqual([a.xp, a.nivel, Number(a.dinheiro), b.xp], [150, 2, 500, 0]);
  assert.equal((await ok(M.from('itens').select('*').eq('personagem_id', p1))).length, 1);
  assert.ok((await textos()).some((t) => t.startsWith('🏆')));
  await erro(M.rpc('encerrar_com_recompensa', premio), /não está ativo/);
});

test('log: cada tipo de linha ganha a sua aparência', () => {
  for (const [t, c] of [['A ataca B: CRÍTICO, 9 de dano', 'ev-critico'], ['A ataca B: errou', 'ev-falha'],
    ['A ataca B: 5 de dano', 'ev-dano'], ['B: dano de 5 (vida 1/6)', 'ev-dano'], ['B: cura de 2 (vida 3/6)', 'ev-cura'],
    ['🎲 A · x: D10 [10] + 1 = 11', 'ev-dado ev-critico'], ['✨ A usa Golpe pesado', 'ev-golpe'], ['Combate iniciado', '']]) {
    assert.equal(classeEvento(t), c, t);
  }
});
