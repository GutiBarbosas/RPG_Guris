// 014: esquiva do mestre, contra-ataque, Intervir e ficha do mestre.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';

let gw, M, J, pj, pm, combate, mon, aliado, heroi;
async function conta(email, nome) {
  const c = createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const erro = async (q, re) => { const r = await q; assert.ok(r.error, 'deveria falhar'); assert.match(r.error.message, re); };
const sql = (q, v) => gw.banco.query(q, v);
const estado = async () => (await sql('select * from public.combates where id=$1', [combate])).rows[0];
// Prepara a vez do monstro com todos de pé.
async function vezDoMonstro(rodada) {
  await sql('update public.personagens set vida_atual=vida_max');
  await sql('update public.participantes set vida_atual=vida_max');
  await sql('update public.combates set vez=$1, agiu=false, pendente=null, rodada=$2 where id=$3', [mon.id, rodada, combate]);
}
const atacar = (alvo) => ok(M.rpc('atacar_com_monstro', { p_ator: mon.id, p_alvo: alvo.id }));

before(async () => {
  gw = await iniciar(54440, 54441);
  await sql('truncate auth.users cascade');
  await sql('delete from public.combates'); await sql('delete from public.monstros');
  M = await conta('gm@r.dev', 'Mestre'); J = await conta('a@r.dev', 'Ana');
  await sql(`select public.promover_mestre('gm@r.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).eq('id', J.id).select());
  pj = await ok(J.rpc('criar_personagem'));
  pm = await ok(M.rpc('criar_personagem', { p_dono: M.id }));
  for (const [c, id] of [[J, pj], [M, pm]]) {
    await ok(c.rpc('montar_personagem', { p_id: id, p_classe: 'espadachim', p_raca: 'lunariano', p_attr_classe: 'forca',
      p_attr_raca: 'constituicao', p_distribuicao: { forca: 4, destreza: 2, constituicao: 2 } }));
  }
  const m = await ok(M.rpc('gerar_monstro', { p_nome: 'Inimigo', p_personagem: pj, p_nivel: 'igual' }));
  combate = await ok(M.rpc('iniciar_combate', { p_nome: 'T', p_personagens: [pj, pm], p_monstros: [m] }));
  const ps = await ok(M.from('participantes').select('*').eq('combate_id', combate));
  mon = ps.find((p) => p.tipo === 'monstro');
  aliado = ps.find((p) => p.personagem_id === pj); heroi = ps.find((p) => p.personagem_id === pm);
});
after(() => gw.parar());

test('só o mestre marca a esquiva', async () => {
  await erro(J.rpc('definir_esquiva', { p_personagem: pj, p_ativa: true }), /mestre/);
  await erro(J.from('esquiva_mestre').insert({ personagem_id: pj }), /permission|permiss/i);
  await ok(M.rpc('definir_esquiva', { p_personagem: pm, p_ativa: true }));
});

test('esquiva 3+ e contra-ataque com 8+, um por rodada', async () => {
  let n = 0, escapou = 0, contras = 0;
  for (let i = 1; i <= 250; i++) {
    await vezDoMonstro(i);
    await atacar(heroi);
    const msg = await ok(M.rpc('reagir', { p_combate: combate, p_reacao: 'esquivar' }));
    const dado = Number(msg.match(/tirou (\d+)/)[1]);
    const errou = /: (errou|FALHA)/.test(msg);
    assert.equal(errou, dado >= 3, msg);
    n++; if (errou) escapou++;
    const c = await estado();
    assert.equal(c.pendente?.tipo === 'contra', dado >= 8, msg);
    if (c.pendente) {
      contras++;
      await erro(J.rpc('contra_atacar', { p_combate: combate, p_sim: true }), /não é seu/);
      const r = await ok(M.rpc('contra_atacar', { p_combate: combate, p_sim: true }));
      assert.match(r, /^Contra-ataque!/);
      assert.equal((await estado()).pendente, null);
      assert.equal((await estado()).vez, mon.id);
    }
  }
  console.log(`# esquivou ${escapou}/${n}; contra-ataques ${contras}/${n}`);
  // Mesma rodada: não ganha segundo contra-ataque.
  for (let i = 0; i < 40; i++) {
    await vezDoMonstro(999);
    await sql(`update public.combates set usos = jsonb_build_object('contra:' || $1::text, 999) where id=$2`, [heroi.id, combate]);
    await atacar(heroi); await ok(M.rpc('reagir', { p_combate: combate, p_reacao: 'esquivar' }));
    assert.equal((await estado()).pendente, null);
  }
});

test('intervir: entra na frente uma vez por rodada', async () => {
  await vezDoMonstro(500);
  await atacar(aliado);
  await erro(J.rpc('intervir', { p_combate: combate }), /Ninguém/);
  const msg = await ok(M.rpc('intervir', { p_combate: combate }));
  assert.match(msg, /esquiva: tirou/);
  await vezDoMonstro(500);
  await atacar(aliado);
  await erro(M.rpc('intervir', { p_combate: combate }), /já interveio/);
  await ok(J.rpc('reagir', { p_combate: combate, p_reacao: 'defender' }));
});
