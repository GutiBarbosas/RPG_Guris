// 028: multiplicador de dano dos inimigos e +2 de Vigor ao Defender.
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
  gw = await iniciar(54520, 54521);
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

const vigor = async () => (await sql('select vigor_atual v from public.personagens where id=$1', [pj])).rows[0].v;
// Golpe até acertar; devolve o dano anunciado e o dado da defesa.
async function golpe(rodada) {
  for (let i = 0; i < 200; i++) {
    await vezDoMonstro(rodada + i);
    await atacar(aliado);
    const msg = await ok(J.rpc('reagir', { p_combate: combate, p_reacao: 'defender' }));
    const m = msg.match(/: (CRÍTICO, )?(\d+) de dano/);
    if (m) {
      const def = Number(msg.match(/× (\d+) \+/)[1]);
      return { dano: Number(m[2]), critico: !!m[1], def };
    }
  }
  assert.fail('não acertou');
}

test('dano do inimigo é multiplicado antes da defesa; só o mestre muda', async () => {
  await sql('update public.monstros set dano_base=6');
  await erro(J.rpc('definir_multiplicador_dano', { p_mult: 1 }), /mestre/);
  await erro(M.rpc('definir_multiplicador_dano', { p_mult: 16 }), /1 a 15/);
  for (const [mult, rodada] of [[3, 1000], [1, 2000], [5, 3000]]) {   // muda com o combate aberto
    await ok(M.rpc('definir_multiplicador_dano', { p_mult: mult }));
    const g = await golpe(rodada);
    const passiva = (await sql('select public._valor(p,$2) v from public.participantes p where id=$1', [aliado.id, 'reducao'])).rows[0].v;
    const red = passiva + (g.def >= 8 ? 5 : 3);
    assert.equal(g.dano, Math.max(1, (6 + (g.critico ? 3 : 0)) * mult - red), JSON.stringify({ mult, ...g }));
  }
});

test('defender devolve 2 de Vigor, uma vez por rodada e sem passar do máximo', async () => {
  const defender = async (rodada) => {
    await vezDoMonstro(rodada); await atacar(aliado);
    await ok(J.rpc('reagir', { p_combate: combate, p_reacao: 'defender' }));
  };
  await sql('update public.personagens set vigor_atual=1');
  await defender(5000); assert.equal(await vigor(), 3);
  await defender(5000); assert.equal(await vigor(), 3);
  await defender(5001); assert.equal(await vigor(), 5);
  await vezDoMonstro(5002); await atacar(aliado);
  await ok(J.rpc('reagir', { p_combate: combate, p_reacao: 'esquivar' }));
  assert.equal(await vigor(), 5);
  await sql('update public.personagens set vigor_atual=vigor_max');
  const max = await vigor();
  await defender(5003); assert.equal(await vigor(), max);
});
