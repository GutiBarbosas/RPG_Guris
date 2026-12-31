// 015: aba Mestre. Permissões no banco e funções de texto.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';
import { lerCapitulo, montarPedido } from '../public/js/mestre/texto.js';

let gw, M, J, V;
const cliente = () => createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
async function conta(email) {
  const c = cliente();
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome: email } } });
  assert.ifError(error); c.id = data.user.id; return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
before(async () => {
  gw = await iniciar(54450, 54451);
  await gw.banco.query('truncate auth.users cascade');
  await gw.banco.query('delete from public.mestre_capitulos; delete from public.mestre_notas');
  M = await conta('gm@m.dev'); J = await conta('j@m.dev'); V = cliente();
  await gw.banco.query(`select public.promover_mestre('gm@m.dev')`);
  await ok(M.from('perfis').update({ ativo: true }).eq('id', J.id).select());
});
after(() => gw.parar());

test('mestre salva nota, capítulo e memória; só um capítulo em andamento', async () => {
  await ok(M.from('mestre_notas').insert({ tipo: 'Pista', texto: 'corrente na torre' }));
  await ok(M.from('mestre_memoria').update({ texto: 'mundo' }).eq('id', 1).select());
  const [a, b] = await ok(M.from('mestre_capitulos').insert([{ titulo: 'A', texto: 'x' }, { titulo: 'B', texto: 'y' }]).select());
  await ok(M.rpc('abrir_capitulo', { p_id: a.id }));
  await ok(M.rpc('abrir_capitulo', { p_id: b.id }));
  await ok(M.rpc('marcar_cena', { p_id: b.id, p_cena: 'Porto', p_feita: true }));
  await ok(M.rpc('marcar_cena', { p_id: b.id, p_cena: 'Porto', p_feita: true }));
  const caps = await ok(M.from('mestre_capitulos').select('*').order('id'));
  assert.deepEqual(caps.map((c) => c.estado), ['rascunho', 'andamento']);
  assert.deepEqual(caps[1].cenas_feitas, ['Porto']);
});

test('jogador e visitante não leem, não gravam e não chamam as funções', async () => {
  for (const c of [J, V]) {
    for (const t of ['mestre_memoria', 'mestre_capitulos', 'mestre_notas']) {
      const r = await c.from(t).select('*');
      assert.ok(r.error || r.data.length === 0, t);
    }
    assert.ok((await c.from('mestre_notas').insert({ tipo: 'Fato', texto: 'invasão' })).error);
    const u = await c.from('mestre_memoria').update({ texto: 'invasão' }).eq('id', 1).select();
    assert.ok(u.error || u.data.length === 0);
    assert.ok((await c.rpc('marcar_cena', { p_id: 1, p_cena: 'x', p_feita: true })).error);
    assert.ok((await c.rpc('abrir_capitulo', { p_id: 1 })).error);
  }
  assert.equal((await ok(M.from('mestre_memoria').select('texto').single())).texto, 'mundo');
});

test('lê o capítulo no formato pedido, com markdown', () => {
  const l = lerCapitulo(`Claro!\n## Título: A ilha sem sinos\n**Ler em voz alta:**\nA névoa abre.\nCenas:\n1. Chegada\n   ao porto\n2) A menina\n### Cena 3: Armazém\n**NPCs**\nLia\nSegredo: o prefeito\nSe o grupo travar:\ndesenho`);
  assert.equal(l.titulo, 'A ilha sem sinos');
  assert.equal(l.ler, 'A névoa abre.');
  assert.deepEqual(l.cenas, ['Chegada ao porto', 'A menina', 'Armazém']);
  assert.equal(l.segredo, 'o prefeito');
  assert.equal(l.travar, 'desenho');
  assert.equal(l.antes, 'Claro!');
  assert.equal(lerCapitulo('texto solto').reconhecido, false);
});

test('pedido separa o que aconteceu do que não aconteceu', () => {
  const p = montarPedido({ tipo: 'Próximo capítulo', memoria: 'Mundo X', grupo: [{ nome: 'Zed', raca: 'Humano', classe: 'Espadachim', nivel: 2 }],
    capitulo: { titulo: 'A', texto: 'Cenas:\n1. Porto\n2. Torre', cenas_feitas: ['Porto'] },
    notas: [{ tipo: 'Fato', texto: 'antigo' }, { tipo: 'Resumo', texto: 'resumo um' }, { tipo: 'Fato', texto: 'novo' },
      { tipo: 'Ponta solta', texto: 'sino', resolvida: false }, { tipo: 'Ponta solta', texto: 'velha', resolvida: true }] });
  for (const t of ['Mundo X', 'Zed, Humano, Espadachim, nível 2', '[aconteceu] Porto', '[NÃO aconteceu ainda] Torre', 'Fato: novo', 'resumo um', '- sino', 'Se o grupo travar:']) assert.ok(p.includes(t), t);
  assert.ok(!p.includes('antigo') && !p.includes('velha'));
});
