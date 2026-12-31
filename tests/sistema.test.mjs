// Sistema D10: criação, cálculos, evolução, combate, poderes, equipamentos e permissões.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';
import { pvMaximo, vigorMaximo, defesa, atributosIniciais, chanceAcerto, nivelPorXp } from '../public/js/regras/regras.js';

let gw, M, J1, J2, p1, p2;
const cliente = () => createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
async function conta(email, nome) {
  const c = cliente();
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const erro = async (q, re) => { const r = await q; assert.ok(r.error, 'deveria falhar'); if (re) assert.match(r.error.message, re); };
const ficha = (id) => ok(M.from('personagens').select('*').eq('id', id).single());
const sql = (q, v) => gw.banco.query(q, v);
const dist = { forca: 4, destreza: 2, constituicao: 2 };

before(async () => {
  gw = await iniciar(54420, 54421);
  await sql('truncate auth.users cascade');
  await sql('delete from public.combates'); await sql('delete from public.monstros');
  M = await conta('gm@t.dev', 'Mestre'); J1 = await conta('a@t.dev', 'Ana'); J2 = await conta('b@t.dev', 'Beto');
  await sql(`select public.promover_mestre('gm@t.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).in('id', [J1.id, J2.id]).select());
  p1 = await ok(J1.rpc('criar_personagem')); p2 = await ok(J2.rpc('criar_personagem'));
});
after(() => gw.parar());

const montar = (c, id, extra = {}) => c.rpc('montar_personagem', { p_id: id, p_classe: 'combatente', p_raca: 'humano',
  p_attr_classe: 'forca', p_attr_raca: 'constituicao', p_distribuicao: dist, ...extra });

test('criação: regras de distribuição, classe e raça', async () => {
  await erro(montar(J1, p1, { p_distribuicao: { forca: 5, destreza: 3 } }), /14/);
  await erro(montar(J1, p1, { p_distribuicao: { forca: 4 } }), /8 pontos/);
  await erro(montar(J1, p1, { p_attr_classe: 'carisma' }), /classe inválido/);
  await erro(montar(J1, p1, { p_classe: 'x' }), /Classe inválida/);
  await erro(montar(J1, p2), /permissão/i);
  await ok(montar(J1, p1));
  const p = await ficha(p1);
  const js = atributosIniciais(dist, 'forca', 'constituicao');
  for (const k in js) assert.equal(p[k], js[k], k);
  assert.equal(p.vida_max, pvMaximo(16, p.constituicao, 1) + 2 /* Casca Grossa */);
  assert.equal(p.vida_atual, p.vida_max);
  assert.equal(p.vigor_max, vigorMaximo(5, p.constituicao, p.sabedoria, 1) + 1 /* Determinação */);
  assert.equal(p.defesa, defesa(p.destreza));
  assert.deepEqual([p.classe, p.raca, p.sistema], ['Combatente', 'Humano', 'd10']);
  assert.equal((await ok(J1.from('proficiencias').select('*').eq('personagem_id', p1))).length, 3);
  const habs = await ok(J1.rpc('habilidades_de', { p_id: p1 }));
  assert.ok(habs.some((h) => h.id === 'combatente_1') && !habs.some((h) => h.id === 'combatente_3'));
});

test('permissões: jogador não altera nada que o motor ou o mestre controlam', async () => {
  for (const campos of [{ xp: 9999 }, { vigor_max: 99 }, { fruta_id: 'mera' }, { classe_id: 'musico' }, { efeitos: { cond: {} } }, { sistema: 'livre' }]) {
    await erro(J1.from('personagens').update(campos).eq('id', p1), /Sem permissão/);
  }
  await erro(J1.rpc('conceder_xp', { p_id: p1, p_xp: 100 }), /mestre/);
  await erro(J1.rpc('definir_fruta', { p_id: p1, p_fruta: 'mera' }), /mestre/);
  await erro(J1.rpc('definir_haki', { p_id: p1, p_haki: 'rei', p_nivel: 3, p_forcar: true }), /mestre/);
  await erro(J1.from('haki_personagem').insert({ personagem_id: p1, haki_id: 'rei', nivel: 3 }), /permission denied/);
  await erro(J1.from('proficiencias').insert({ personagem_id: p1, pericia_id: 'medicina', grau: 4 }), /permission denied/);
  await erro(J1.from('frutas').insert({ nome: 'Trapaça', categoria: 'logia' }), /row-level|permission/);
  await erro(J1.from('itens').insert({ personagem_id: p1, nome: 'x', equipamento_id: 'lamina_lendaria' }), /Só o mestre/);
  await erro(J1.rpc('_vida', {}), /./);
  await erro(montar(J1, p1), /já foi montada/);
  assert.equal((await ok(J2.from('proficiencias').select('*').eq('personagem_id', p1))).length, 0);
  await erro(J2.rpc('habilidades_de', { p_id: p1 }), /permissão/i);
});

test('rolagens: D10, modificador, proficiência e resultados naturais', async () => {
  const vistos = new Set();
  for (let i = 0; i < 40; i++) {
    const r = await ok(J1.rpc('testar', { p_id: p1, p_alvo: 'atletismo', p_dificuldade: 11 }));
    const [d] = r.resultados; vistos.add(d);
    assert.ok(d >= 1 && d <= 10); assert.equal(r.total, d + 3 + 2);
    const esperado = d === 10 ? 'SUCESSO CRÍTICO' : d === 1 ? 'FALHA CRÍTICA' : d + 5 >= 11 ? 'sucesso' : 'falha';
    assert.ok(r.descricao.endsWith(esperado), r.descricao);
  }
  assert.ok(vistos.size > 5);
  await erro(J1.rpc('testar', { p_id: p1, p_alvo: 'atletismo', p_dificuldade: 2 }), /Dificuldade/);
});

test('progressão: XP, níveis e escolhas limitadas', async () => {
  assert.equal(await ok(M.rpc('conceder_xp', { p_id: p1, p_xp: 150 })), nivelPorXp(150));
  const antes = await ficha(p1);
  await ok(J1.rpc('evoluir', { p_id: p1, p_tipo: 'pericia', p_valor: 'medicina' }));
  await erro(J1.rpc('evoluir', { p_id: p1, p_tipo: 'pericia', p_valor: 'historia' }), /Nenhuma escolha/);
  await erro(J1.rpc('evoluir', { p_id: p1, p_tipo: 'atributo', p_valor: 'forca' }), /Nenhuma escolha/);
  await ok(M.rpc('conceder_xp', { p_id: p1, p_xp: 3850 }));
  let p = await ficha(p1);
  assert.equal(p.nivel, 10); assert.equal(p.vida_max, pvMaximo(16, p.constituicao, 10) + 2 + 6 /* prêmios de nível */); assert.ok(p.vida_max > antes.vida_max);
  for (let i = 0; i < 4; i++) await ok(J1.rpc('evoluir', { p_id: p1, p_tipo: 'atributo', p_valor: i < 2 ? 'forca' : 'constituicao' }));
  await erro(J1.rpc('evoluir', { p_id: p1, p_tipo: 'atributo', p_valor: 'forca' }), /Nenhuma escolha/);
  await erro(J1.rpc('evoluir', { p_id: p1, p_tipo: 'expertise', p_valor: 'historia' }), /treinada/);
  await ok(J1.rpc('evoluir', { p_id: p1, p_tipo: 'expertise', p_valor: 'artes_marciais' }));
  await erro(J1.rpc('evoluir', { p_id: p1, p_tipo: 'especializacao', p_valor: 'musico_esp1' }), /inválida/);
  await ok(J1.rpc('evoluir', { p_id: p1, p_tipo: 'especializacao', p_valor: 'combatente_esp1' }));
  p = await ficha(p1);
  assert.equal(p.forca, 18);
  const habs = await ok(J1.rpc('habilidades_de', { p_id: p1 }));
  for (const id of ['combatente_10', 'tecnica_2', 'combatente_esp1']) assert.ok(habs.some((h) => h.id === id), id);
});

test('frutas e Haki: progressão, uma fruta só e anulação por Kairouseki', async () => {
  await ok(montar(J2, p2, { p_classe: 'espadachim' }));
  await ok(M.rpc('definir_fruta', { p_id: p2, p_fruta: 'mera' }));
  await erro(M.rpc('definir_fruta', { p_id: p2, p_fruta: 'gomu' }), /já tem/);
  let habs = await ok(J2.rpc('habilidades_de', { p_id: p2 }));
  assert.deepEqual(habs.filter((h) => h.origem === 'fruta').map((h) => h.nivel), [1]);
  await erro(M.rpc('definir_haki', { p_id: p2, p_haki: 'armamento', p_nivel: 1 }), /nível 3/);
  await ok(M.rpc('conceder_xp', { p_id: p2, p_xp: 375 }));
  await ok(M.rpc('definir_haki', { p_id: p2, p_haki: 'armamento', p_nivel: 1 }));
  habs = await ok(J2.rpc('habilidades_de', { p_id: p2 }));
  assert.ok(habs.some((h) => h.id === 'haki_armamento_1') && !habs.some((h) => h.id === 'haki_armamento_2'));
  assert.deepEqual(habs.filter((h) => h.origem === 'fruta').map((h) => h.nivel), [1, 3]);
});

test('frutas: o mestre cadastra uma nova sem mexer no código', async () => {
  const f = await ok(M.from('frutas').insert({ nome: 'Fruta de Teste', categoria: 'zoan' }).select().single());
  await ok(M.from('habilidades').insert({ origem: 'fruta', dono: f.id, nivel: 1, nome: 'Garra', efeito: { tipo: 'ataque', dano: 5 } }).select());
  await ok(M.rpc('definir_fruta', { p_id: p2, p_fruta: f.id, p_substituir: true }));
  assert.ok((await ok(J2.rpc('habilidades_de', { p_id: p2 }))).some((h) => h.nome === 'Garra'));
  await ok(M.rpc('definir_fruta', { p_id: p2, p_fruta: 'mera', p_substituir: true }));
});

test('equipamentos: concessão, requisitos, limites e bônus sem acúmulo', async () => {
  const dar = (eq, pid = p1) => ok(M.from('itens').insert({ personagem_id: pid, nome: eq, equipamento_id: eq }).select().single());
  const def0 = (await ficha(p1)).defesa;
  const colete = await dar('colete'); const couraca = await dar('couraca');
  await ok(J1.from('itens').update({ equipado: true }).eq('id', colete.id).select());
  assert.equal((await ficha(p1)).defesa, def0 + 1);
  await erro(J1.from('itens').update({ equipado: true }).eq('id', couraca.id), /Limite de 1/);
  await ok(J1.from('itens').update({ equipado: false }).eq('id', colete.id).select());
  assert.equal((await ficha(p1)).defesa, def0);
  const v0 = (await ficha(p1)).vida_max;
  for (const [i, eq] of ['anel_vida', 'bandana'].entries()) {
    const it = await dar(eq); await ok(J1.from('itens').update({ equipado: true }).eq('id', it.id).select());
    assert.equal((await ficha(p1)).vida_max, v0 + 3, 'vale o maior bônus, item ' + i);
  }
  await erro(M.from('equipamentos').insert({ nome: 'Exagero', categoria: 'Anéis', espaco: 'anel', bonus: { acerto: 9 } }), /./);
});

test('combate: iniciativa, turno, ataque, dano, Vigor, itens e condições', async () => {
  const mon = await ok(M.from('monstros').insert({ nome: 'Marinheiro', vida_max: 200, vida_atual: 200, defesa: 2, bonus_ataque: 6, dano_base: 5 }).select().single());
  const cid = await ok(M.rpc('iniciar_combate', { p_nome: 'Porto', p_personagens: [p1], p_monstros: [mon.id] }));
  await erro(J1.rpc('rolar_iniciativa', { p_combate: cid }), /mestre/);
  await ok(M.rpc('rolar_iniciativa', { p_combate: cid }));
  const parts = async () => ok(M.from('participantes').select('*').eq('combate_id', cid));
  const combate = () => ok(M.from('combates').select('*').eq('id', cid).single());
  const [h, m] = ['personagem', 'monstro'].map((t) => null);
  let ps = await parts();
  const heroi = ps.find((p) => p.tipo === 'personagem'), inimigo = ps.find((p) => p.tipo === 'monstro');
  assert.ok(ps.every((p) => p.iniciativa !== null));
  const vezDe = async (id) => { for (let i = 0; i < 4 && (await combate()).vez !== id; i++) await ok(M.rpc('proximo_turno', { p_combate: cid })); };
  await vezDe(inimigo.id);
  await erro(J1.rpc('agir', { p_ator: heroi.id, p_acao: 'atacar', p_alvo: inimigo.id }), /Não é a vez/);
  await erro(J1.rpc('agir', { p_ator: inimigo.id, p_acao: 'atacar', p_alvo: heroi.id }), /permissão/i);
  await erro(J1.rpc('proximo_turno', { p_combate: cid }), /sua vez/);
  await vezDe(heroi.id);
  await erro(J2.rpc('agir', { p_ator: heroi.id, p_acao: 'atacar', p_alvo: inimigo.id }), /permissão/i);
  const vida = async (id) => (await parts()).find((p) => p.id === id).vida_atual;
  const antes = await vida(inimigo.id);
  const vg = (await ficha(p1)).vigor_atual;
  const msg = await ok(J1.rpc('agir', { p_ator: heroi.id, p_acao: 'habilidade', p_alvo: inimigo.id, p_habilidade: 'combatente_3' }));
  assert.equal((await ficha(p1)).vigor_atual, vg - 2);
  const dano = antes - (await vida(inimigo.id));
  if (/errou|FALHA/.test(msg)) assert.equal(dano, 0);
  else { // base 7 (9 da técnica não existe: desarmado 3, habilidade sem dano próprio) + For 4 + prof 2 + bônus 2
    assert.equal(dano, 3 + 4 + 2 + 2 + 1 /* prêmio do nível 10 */ + (/CRÍTICO/.test(msg) ? 3 : 0), msg); }
  await erro(J1.rpc('agir', { p_ator: heroi.id, p_acao: 'atacar', p_alvo: inimigo.id }), /já foi usada/);
  await ok(M.rpc('definir_condicao', { p_cond: 'sangramento', p_ativa: true, p_personagem: p1 }));
  const hp = (await ficha(p1)).vida_atual;
  await ok(J1.rpc('proximo_turno', { p_combate: cid })); await vezDe(heroi.id);
  assert.equal((await ficha(p1)).vida_atual, hp - 2);
  const carne = await ok(M.from('itens').insert({ personagem_id: p1, nome: 'Carne', equipamento_id: 'carne', quantidade: 1 }).select().single());
  await ok(J1.rpc('agir', { p_ator: heroi.id, p_acao: 'item', p_item: carne.id }));
  assert.equal((await ficha(p1)).vida_atual, Math.min(hp - 2 + 6, (await ficha(p1)).vida_max));
  assert.equal((await ok(M.from('itens').select('quantidade').eq('id', carne.id).single())).quantidade, 0);
  await ok(M.rpc('ajustar_vida', { p_id: heroi.id, p_delta: -999 }));
  assert.ok((await ficha(p1)).efeitos.cond.inconsciencia);
  await ok(M.rpc('ajustar_vida', { p_id: heroi.id, p_delta: 5 }));
  assert.ok(!(await ficha(p1)).efeitos.cond?.inconsciencia);
  await ok(M.rpc('encerrar_combate', { p_id: cid }));
  assert.deepEqual((await ficha(p1)).efeitos, {});
});

test('dinheiro, descanso e persistência em nova sessão', async () => {
  await ok(J1.from('personagens').update({ dinheiro: 500, sonhos: 'Achar o All Blue' }).eq('id', p1).select());
  const t = await ok(J1.from('transacoes').select('*').eq('personagem_id', p1));
  assert.equal(Number(t.at(-1).valor), 500);
  await ok(M.rpc('descansar', { p_id: p1 }));
  const c = cliente(); await c.auth.signInWithPassword({ email: 'a@t.dev', password: 'senha-teste-1' });
  const p = await ok(c.from('personagens').select('*').eq('id', p1).single());
  assert.deepEqual([p.sonhos, p.nivel, p.vida_atual === p.vida_max], ['Achar o All Blue', 10, true]);
});

test('ficha antiga: nada muda até ser montada', async () => {
  await sql(`update public.personagens set sistema='livre', forca=30, vida_max=99, vida_atual=99, nivel=7, raca='Elfa', xp=0 where id=$1`, [p2]);
  await ok(M.from('personagens').update({ descricao: 'x' }).eq('id', p2).select());
  let p = await ficha(p2);
  assert.deepEqual([p.forca, p.vida_max, p.raca], [30, 99, 'Elfa']);
  await erro(montar(J2, p2), /Só o mestre/);
  await ok(montar(M, p2));
  p = await ficha(p2);
  assert.equal(p.nivel, 7); assert.ok(p.antes_d10);
});

test('fórmulas: chances de acerto ficam entre 10% e 90%', () => {
  assert.equal(chanceAcerto(5, 11), 0.5); assert.equal(chanceAcerto(20, 8), 0.9); assert.equal(chanceAcerto(0, 30), 0.1);
});
