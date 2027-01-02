// 023: golpes de classe novos e evolução pelo uso (8 = II, máximo 3 por luta, desfazer devolve).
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
const nova = () => ok(M.rpc('iniciar_combate', { p_nome: 'T', p_personagens: [pj], p_monstros: [mon] }));
async function lutar() {
  combate = await nova();
  eu = (await sql('select * from public.participantes where combate_id=$1 and personagem_id=$2', [combate, pj]))[0];
}
async function golpe() {
  await sql('update public.combates set vez=$1, agiu=false, pendente=null where id=$2', [eu.id, combate]);
  await sql('update public.personagens set vigor_atual=vigor_max, vida_atual=vida_max where id=$1', [pj]);
  await sql('update public.participantes set vida_atual=vida_max where combate_id=$1', [combate]);
  const alvo = (await sql("select id from public.participantes where combate_id=$1 and tipo='monstro'", [combate]))[0].id;
  return ok(J.rpc('agir', { p_ator: eu.id, p_acao: 'habilidade', p_alvo: alvo, p_habilidade: 'atirador_1a', p_item: null }));
}
const usos = async () => (await sql('select usos from public.usos_habilidade where personagem_id=$1', [pj]))[0]?.usos ?? 0;
const grau = async () => (await sql('select nivel, pago from public.tecnicas_nivel where personagem_id=$1', [pj]))[0];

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

test('toda classe tem golpe ativo nos níveis 1, 13, 16 e 20', async () => {
  const r = await sql(`select c.id from public.classes c where (select count(*) from public.habilidades h
    where h.origem='classe' and h.dono=c.id and h.nivel in (1,13,16,20) and h.efeito->>'tipo' <> 'passivo') < 4`);
  assert.deepEqual(r, []);
});

test('máximo de 3 usos por luta e II no oitavo uso, sem gastar ponto', async () => {
  await ok(M.rpc('conceder_xp', { p_id: pj, p_xp: 700 }));
  for (let luta = 1; luta <= 3; luta++) {
    await lutar();
    let msg;
    for (let i = 0; i < 4; i++) msg = await golpe();
    assert.equal(await usos(), Math.min(luta * 3, 9), msg);
    if (luta < 3) { assert.equal(await grau(), undefined); await ok(M.rpc('encerrar_com_recompensa', { p_combate: combate, p_personagens: [], p_xp: 0, p_dinheiro: 0, p_equipamento: null })); }
  }
  assert.deepEqual(await grau(), { nivel: 2, pago: 0 });
  const h = await ok(J.rpc('habilidades_de', { p_id: pj }));
  assert.equal(h.find((x) => x.id === 'atirador_1a').nome, 'Tiro Rápido II');
  // o ponto de técnica continua livre: III por ponto exige nível 7
  await ok(M.rpc('conceder_xp', { p_id: pj, p_xp: 1300 }));
  await ok(J.rpc('melhorar_habilidade', { p_id: pj, p_hab: 'atirador_1a' }));
  assert.deepEqual(await grau(), { nivel: 3, pago: 2 });
});

test('desfazer jogada devolve o uso', async () => {
  await ok(M.rpc('encerrar_com_recompensa', { p_combate: combate, p_personagens: [], p_xp: 0, p_dinheiro: 0, p_equipamento: null }));
  await lutar();
  const antes = await usos();
  await golpe();
  assert.equal(await usos(), antes + 1);
  await ok(M.rpc('desfazer_jogada', { p_combate: combate }));
  assert.equal(await usos(), antes);
});
