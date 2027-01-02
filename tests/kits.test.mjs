import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';
let gw, M, J, tank, esp, ati, med;
async function conta(email, nome) {
  const c = createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const erro = async (q, re) => { const r = await q; assert.ok(r.error, 'deveria falhar'); assert.match(r.error.message, re); };
const q = async (s, a) => (await gw.banco.query(s, a)).rows;
const montar = async (c, id, classe) => ok(c.rpc('montar_personagem', { p_id: id, p_classe: classe, p_raca: 'humano',
  p_attr_classe: (await q('select to_jsonb(c) j from public.classes c where id=$1', [classe]))[0].j.atributos[0],
  p_attr_raca: 'constituicao', p_distribuicao: { forca: 2, destreza: 4, constituicao: 2 } }));
before(async () => {
  gw = await iniciar(54494, 54495);
  await q('truncate auth.users cascade');
  M = await conta('gm@s.dev', 'Mestre'); J = await conta('a@s.dev', 'Ana');
  await q(`select public.promover_mestre('gm@s.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).eq('id', J.id).select());
  tank = await ok(J.rpc('criar_personagem')); await montar(J, tank, 'agente');
  for (const [c, nome] of [['espadachim', 'e'], ['atirador', 'a'], ['medico', 'm']]) {
    const P = await conta(`kit-${nome}@s.dev`, nome);
    await ok(M.from('perfis').update({ ativo: true }).eq('id', P.id).select());
    const id = await ok(P.rpc('criar_personagem')); await montar(P, id, c);
    if (nome === 'e') esp = id; else if (nome === 'a') ati = id; else med = id;
  }
});
after(() => gw.parar());
const bonus = async (id) => (await q('select public._bonus(p) b from public.personagens p where id=$1', [id]))[0].b;
const nivel = (id, n) => ok(M.rpc('definir_nivel', { p_id: id, p_nivel: n }));
const equipados = async (id) => q('select i.id, e.id eq, e.espaco, e.sorteio, e.bonus from public.itens i join public.equipamentos e on e.id=i.equipamento_id where i.personagem_id=$1 and i.equipado order by e.espaco, e.sorteio', [id]);
const armas = async (id, k) => (await q('select public._armas($1, e, $2) v from public.equipamentos e where e.id=\'katana\'', [id, k]))[0].v;
const vant = (id, l) => q(`insert into public.vantagens_ficha (personagem_id, aprovadas) values ($1,$2) on conflict (personagem_id) do update set aprovadas=excluded.aprovadas`, [id, l]);

test('totais de cada kit batem com a tabela, faixa por faixa', async () => {
  const TAB = {
    tank: [{ pv: 3, def: 1 }, { pv: 4, def: 2, dano: 2 }, { pv: 4, def: 2, reducao: 2, dano: 2, acerto: 1 }, { pv: 4, def: 3, reducao: 3, dano: 3, acerto: 2 }],
    esp: [{ dano: 1, vigor: 1 }, { dano: 2, acerto: 1, vigor: 1 }, { dano: 3, acerto: 1, vigor: 2 }, { dano: 3, acerto: 3, vigor: 2, def: 1 }],
    med: [{ vigor: 1, cura: 1 }, { cura: 3, vigor: 1, def: 1 }, { cura: 4, vigor: 2, def: 1 }, { cura: 6, vigor: 2, def: 2 }],
  };
  TAB.ati = TAB.esp;
  const ids = { tank, esp, ati, med };
  for (const [nome, id] of Object.entries(ids)) {
    await ok(M.rpc('entregar_set', { p_id: id }));
    for (let f = 0; f < 4; f++) {
      await nivel(id, [2, 5, 10, 15][f]);
      if (f) await ok(M.rpc('liberar_faixa', { p_id: id }));
      const com = await bonus(id), w = { dano: await armas(id, 'dano'), acerto: await armas(id, 'acerto') };
      await q('update public.itens set equipado=false where personagem_id=$1', [id]);
      const sem = await bonus(id);
      await q('update public.itens set equipado=true where personagem_id=$1', [id]);
      for (const k of ['pv', 'vigor', 'def', 'dano', 'acerto', 'cura', 'reducao']) {
        const ganho = com[k] - sem[k] + (w[k] ?? 0);
        assert.equal(ganho, TAB[nome][f][k] ?? 0, `${nome} faixa ${f + 1} ${k}`);
      }
    }
  }
});
test('nível 1 sem bônus; classe sem kit é recusada', async () => {
  await nivel(esp, 1);
  assert.equal(await armas(esp, 'dano'), 0);
  const x = await ok(M.rpc('criar_personagem', { p_dono: M.id })); await montar(M, x, 'ninja');
  await erro(M.rpc('entregar_set', { p_id: x }), /não há kit/);
  await q('delete from public.personagens where id=$1', [x]);
  await nivel(esp, 15);
});
test('2ª arma só com Duas mãos e soma dano/ataque', async () => {
  const [it] = await q(`insert into public.itens (personagem_id,nome,equipamento_id) values ($1,'Sabre','sorteio_sabre_4_2') returning id`, [esp]);
  await erro(M.from('itens').update({ equipado: true }).eq('id', it.id), /Limite/);
  await vant(esp, ['duas_maos']);
  await ok(M.from('itens').update({ equipado: true }).eq('id', it.id));
  assert.equal(await armas(esp, 'dano'), 5);
  assert.equal(await armas(esp, 'acerto'), 3);
  await vant(esp, []);
  const a = (await equipados(esp)).filter((i) => i.espaco === 'arma');
  assert.equal(a.length, 1); assert.equal(a[0].sorteio, false);
});
test('sorteio: só o que melhora, substitui e respeita Duas mãos', async () => {
  await erro(J.rpc('sortear_item', { p_id: tank }), /mestre/i);
  const vistos = new Set();
  for (let n = 0; n < 60; n++) {
    const r = await M.rpc('sortear_item', { p_id: tank });
    if (r.error) { assert.match(r.error.message, /Nada a sortear/); break; }
    vistos.add(r.data.split(' (')[0]);
  }
  assert.ok(!vistos.has('Pingente de Sal') && !vistos.has('Anel de Coral') && !vistos.has('Adaga Gêmea') && !vistos.has('Sabre Curto'), [...vistos].join());
  let e = await equipados(tank);
  assert.equal(e.filter((i) => i.espaco === 'acessorio').length, 2);
  assert.equal(e.filter((i) => i.espaco === 'arma').length, 1);
  await vant(ati, ['duas_maos']);
  for (let n = 0; n < 40; n++) { const r = await M.rpc('sortear_item', { p_id: ati }); if (r.error) break; assert.ok(!r.data.startsWith('Amuleto'), r.data); }
  e = await equipados(ati);
  assert.equal(e.filter((i) => i.espaco === 'arma').length, 2);
  assert.ok(e.filter((i) => i.espaco === 'acessorio').length <= 2);
});
test('reforço desliga no Raro e não volta', async () => {
  const id = await ok(M.rpc('criar_personagem', { p_dono: M.id })); await montar(M, id, 'atirador');
  await ok(M.rpc('definir_reforco', { p_id: id, p_sim: true }));
  await ok(M.rpc('entregar_set', { p_id: id }));
  const n = async () => (await q(`select count(*)::int n from public.bonus_mestre where personagem_id=$1 and motivo='reforco_mestre'`, [id]))[0].n;
  await nivel(id, 10); await ok(M.rpc('liberar_faixa', { p_id: id })); assert.equal(await n(), 3);
  await ok(M.rpc('liberar_faixa', { p_id: id })); assert.equal(await n(), 0);
  await erro(M.rpc('definir_reforco', { p_id: id, p_sim: true }), /Raro/);
});
