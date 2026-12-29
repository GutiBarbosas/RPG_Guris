// Testes de permissões e regras, pela API REST (mesmo caminho da produção).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { iniciar, ANON } from './gateway.mjs';

let gw, M, J1, J2, anon, p1, p2;
const cliente = () => createClient(gw.url, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
async function conta(email, nome) {
  const c = cliente();
  const { data, error } = await c.auth.signUp({ email, password: 'senha-teste-1', options: { data: { nome } } });
  assert.ifError(error);
  c.id = data.user.id;
  return c;
}
const ok = async (q) => { const r = await q; assert.ifError(r.error); return r.data; };
const erro = async (q, re) => { const r = await q; assert.ok(r.error, 'deveria falhar'); if (re) assert.match(r.error.message, re); };
/** RLS faz UPDATE/DELETE de linha alheia afetar zero linhas. */
const nada = async (q) => assert.equal((await ok(q.select())).length, 0);
const um = (c, t, id) => ok(c.from(t).select('*').eq('id', id).single());

before(async () => {
  gw = await iniciar(54410, 54411);
  M = await conta('mestre@t.dev', 'Mestre');
  J1 = await conta('j1@t.dev', 'Ana');
  J2 = await conta('j2@t.dev', 'Beto');
  anon = cliente();
});
after(() => gw.parar());

test('acesso: conta nova não lê nem cria nada', async () => {
  for (const t of ['permissoes_campos', 'combates', 'rolagens', 'campos_personalizados']) assert.equal((await ok(J1.from(t).select('*'))).length, 0, t);
  await erro(J1.rpc('criar_personagem'), /permissão/i);
  await erro(J1.rpc('rolar', { p_dado: 20 }), /permissão/i);
  await erro(J1.from('imagens').insert({ dados: 'data:image/png;base64,AAAA' }));
  await nada(J1.from('perfis').update({ ativo: true }).eq('id', J1.id));
});

test('acesso: visitante sem login é recusado em todas as tabelas', async () => {
  for (const t of ['perfis', 'imagens', 'personagens', 'permissoes_campos', 'campos_personalizados', 'valores_campos',
    'itens', 'monstros', 'combates', 'participantes', 'eventos_combate', 'rolagens', 'sussurros', 'ajustes_vida']) await erro(anon.from(t).select('*'), /permission denied/);
  await erro(anon.rpc('rolar', { p_dado: 20 }), /permission denied/);
});

test('banco: RLS ligado em todas as tabelas', async () => {
  const { rows } = await gw.banco.query(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`);
  assert.deepEqual(rows, []);
});

test('mestre: promoção só pelo SQL Editor; papel não muda pela API', async () => {
  await erro(J1.rpc('promover_mestre', { p_email: 'j1@t.dev' }), /permission denied/);
  await gw.banco.query(`select public.promover_mestre('mestre@t.dev')`);
  await erro(M.from('perfis').update({ papel: 'mestre' }).eq('id', J1.id), /permission denied/);
  await erro(M.from('perfis').update({ ativo: false }).eq('id', M.id), /mestre não pode/);
});

test('acesso: mestre libera e o limite de 5 jogadores vale', async () => {
  await ok(M.from('perfis').update({ ativo: true }).in('id', [J1.id, J2.id]).select());
  const extras = [];
  for (let i = 3; i <= 6; i++) extras.push(await conta(`j${i}@t.dev`, 'J' + i));
  for (const c of extras.slice(0, 3)) await ok(M.from('perfis').update({ ativo: true }).eq('id', c.id).select());
  await erro(M.from('perfis').update({ ativo: true }).eq('id', extras[3].id), /Limite de 5/);
  for (const c of extras.slice(0, 3)) await ok(M.from('perfis').update({ ativo: false }).eq('id', c.id).select());
  assert.equal((await ok(J1.from('perfis').select('*'))).length, 1);
});

test('fichas: criação e isolamento entre jogadores', async () => {
  p1 = await ok(J1.rpc('criar_personagem'));
  await erro(J1.rpc('criar_personagem', { p_dono: J2.id }), /permissão/i);
  await erro(J1.rpc('criar_personagem'), /duplicate/);
  p2 = await ok(M.rpc('criar_personagem', { p_dono: J2.id }));
  await erro(J1.from('personagens').insert({ dono_id: J1.id, nivel: 99 }), /permission denied/);
  assert.deepEqual((await ok(J1.from('personagens').select('id'))).map((x) => x.id), [p1]);
  assert.equal((await ok(M.from('personagens').select('id'))).length, 2);
  await nada(J1.from('personagens').update({ nome: 'invadido' }).eq('id', p2));
  await nada(J1.from('personagens').delete().eq('id', p2));
  await nada(J1.from('personagens').delete().eq('id', p1));
});

test('fichas: só campos liberados; mestre edita tudo', async () => {
  await ok(J1.from('personagens').update({ nome: 'Aria', historia: 'Nasceu no porto.' }).eq('id', p1).select());
  await erro(J1.from('personagens').update({ forca: 18 }).eq('id', p1), /Sem permissão.*forca/);
  await erro(J1.from('personagens').update({ nome: 'x', nivel: 9 }).eq('id', p1), /nivel/);
  await erro(J1.from('personagens').update({ dono_id: J2.id }).eq('id', p1), /vínculo/);
  await ok(M.from('personagens').update({ forca: 18, vida_max: 30, vida_atual: 30 }).eq('id', p1).select());
  await ok(M.from('permissoes_campos').update({ jogador_edita: true }).eq('campo', 'forca').select());
  await ok(J1.from('personagens').update({ forca: 17 }).eq('id', p1).select());
  await ok(M.from('permissoes_campos').update({ jogador_edita: false }).eq('campo', 'forca').select());
  await erro(J1.from('personagens').update({ forca: 16 }).eq('id', p1), /forca/);
  await nada(J1.from('permissoes_campos').update({ jogador_edita: true }).eq('campo', 'xp'));
  await erro(J1.from('personagens').update({ vida_atual: 999 }).eq('id', p1), /máxima/);
});

test('concorrência: versão antiga não grava por cima', async () => {
  const antes = await um(M, 'personagens', p1);
  await ok(M.from('personagens').update({ raca: 'Elfa' }).eq('id', p1).eq('versao', antes.versao).select());
  await nada(J1.from('personagens').update({ raca: 'Anã' }).eq('id', p1).eq('versao', antes.versao));
  const depois = await um(J1, 'personagens', p1);
  assert.equal(depois.raca, 'Elfa');
  assert.equal(depois.versao, antes.versao + 1);
});

test('campos personalizados', async () => {
  await erro(J1.from('campos_personalizados').insert({ nome: 'Fama', tipo: 'numero' }), /row-level/);
  const fama = (await ok(M.from('campos_personalizados').insert({ nome: 'Fama', tipo: 'numero' }).select().single())).id;
  const apelido = (await ok(M.from('campos_personalizados').insert({ nome: 'Apelido', tipo: 'texto', jogador_edita: true }).select().single())).id;
  await erro(J1.from('valores_campos').insert({ personagem_id: p1, campo_id: fama, valor: '9' }), /row-level/);
  await ok(J1.from('valores_campos').insert({ personagem_id: p1, campo_id: apelido, valor: 'Gaivota' }));
  await erro(J1.from('valores_campos').insert({ personagem_id: p2, campo_id: apelido, valor: 'x' }), /row-level/);
  await erro(M.from('valores_campos').insert({ personagem_id: p1, campo_id: fama, valor: 'muita' }), /números/);
  await ok(M.from('valores_campos').insert({ personagem_id: p1, campo_id: fama, valor: '9' }));
  assert.equal((await ok(J2.from('valores_campos').select('*'))).length, 0);
  await nada(J1.from('valores_campos').update({ valor: '100' }).eq('campo_id', fama));
  await erro(M.from('campos_personalizados').update({ tipo: 'texto' }).eq('id', fama), /tipo/);
  await nada(J1.from('campos_personalizados').delete().eq('id', fama));
  await ok(M.from('campos_personalizados').update({ nome: 'Renome', descricao: 'Fama no mar' }).eq('id', fama).select());
  await ok(M.from('campos_personalizados').delete().eq('id', fama).select());
  assert.equal((await ok(M.from('valores_campos').select('*'))).length, 1);
});

test('inventário', async () => {
  const item = (await ok(J1.from('itens').insert({ personagem_id: p1, nome: 'Corda' }).select().single())).id;
  await erro(J1.from('itens').insert({ personagem_id: p2, nome: 'x' }), /row-level/);
  assert.equal((await ok(J2.from('itens').select('*'))).length, 0);
  await nada(J2.from('itens').delete().eq('id', item));
  await ok(J1.from('itens').update({ quantidade: 3, equipado: true }).eq('id', item).select());
  await erro(J1.from('itens').update({ personagem_id: p2 }).eq('id', item), /row-level/);
  await ok(M.from('permissoes_campos').update({ jogador_edita: false }).eq('campo', 'inventario').select());
  await nada(J1.from('itens').update({ quantidade: 99 }).eq('id', item));
  await erro(J1.from('itens').insert({ personagem_id: p1, nome: 'y' }), /row-level/);
  await ok(M.from('permissoes_campos').update({ jogador_edita: true }).eq('campo', 'inventario').select());
  await ok(J1.from('itens').delete().eq('id', item).select());
});

test('imagens: privadas por dono e não sequestráveis', async () => {
  const dados = 'data:image/png;base64,iVBORw0KGgo=';
  const img2 = (await ok(J2.from('imagens').insert({ dados }).select('id').single())).id;
  assert.equal((await ok(J1.from('imagens').select('id'))).length, 0);
  await erro(J1.from('personagens').update({ imagem_id: img2 }).eq('id', p1), /Imagem inválida/);
  await erro(J1.from('imagens').insert({ dados: 'data:text/html;base64,AAAA' }), /check/);
  const img1 = (await ok(J1.from('imagens').insert({ dados }).select('id').single())).id;
  await ok(J1.from('personagens').update({ imagem_id: img1 }).eq('id', p1).select());
});

let goblin, combate, partP, partM;
test('monstros: somente o mestre', async () => {
  await erro(J1.from('monstros').insert({ nome: 'x' }), /row-level/);
  goblin = (await ok(M.from('monstros').insert({ nome: 'Goblin', vida_atual: 7, vida_max: 7, observacoes: 'SEGREDO', dano: '1d6' }).select().single())).id;
  assert.equal((await ok(J1.from('monstros').select('*'))).length, 0);
  await nada(J1.from('monstros').delete().eq('id', goblin));
});

test('combate: início, participantes e iniciativa', async () => {
  await erro(J1.rpc('iniciar_combate', { p_nome: 'x' }), /Apenas o mestre/);
  await erro(J1.from('combates').insert({ nome: 'x' }), /permission denied/);
  combate = await ok(M.rpc('iniciar_combate', { p_nome: 'Emboscada', p_personagens: [p1], p_monstros: [goblin, goblin] }));
  await erro(M.rpc('iniciar_combate', { p_nome: 'outro' }), /Já existe/);
  const ps = await ok(J2.from('participantes').select('*'));
  assert.deepEqual(ps.map((p) => p.nome).sort(), ['Aria', 'Goblin', 'Goblin 2']);
  assert.ok(!JSON.stringify(ps).includes('SEGREDO'), 'segredo do monstro vazou');
  partP = ps.find((p) => p.tipo === 'personagem').id;
  partM = ps.find((p) => p.nome === 'Goblin').id;
  await nada(J1.from('participantes').update({ iniciativa: 30 }).eq('id', partP));
  await ok(M.from('participantes').update({ iniciativa: 15, condicoes: 'envenenada' }).eq('id', partP).select());
  await erro(M.from('participantes').update({ vida_atual: 1 }).eq('id', partM), /permission denied/);
  await erro(M.rpc('adicionar_participante', { p_combate: combate, p_personagem: p1 }), /já está/);
});

test('combate: dano e cura atômicos, refletidos na ficha', async () => {
  await erro(J1.rpc('ajustar_vida', { p_id: partM, p_delta: -5 }), /Apenas o mestre/);
  await Promise.all([1, 2, 3, 4, 5].map(() => ok(M.rpc('ajustar_vida', { p_id: partP, p_delta: -2 }))));
  assert.equal((await um(J1, 'personagens', p1)).vida_atual, 20);
  assert.equal((await um(J2, 'participantes', partP)).vida_atual, 20);
  await ok(M.rpc('ajustar_vida', { p_id: partM, p_delta: -100 }));
  assert.equal((await um(M, 'participantes', partM)).vida_atual, 0);
  await ok(M.rpc('ajustar_vida', { p_id: partM, p_delta: 3 }));
  assert.equal((await um(M, 'participantes', partM)).vida_atual, 3);
  assert.equal((await um(M, 'monstros', goblin)).vida_atual, 7);
  await ok(J1.from('personagens').update({ vida_atual: 25 }).eq('id', p1).select());
  assert.equal((await um(M, 'participantes', partP)).vida_atual, 25);
  await ok(M.from('eventos_combate').insert({ combate_id: combate, texto: 'A ponte caiu.' }));
  await erro(J1.from('eventos_combate').insert({ combate_id: combate, texto: 'falso' }), /row-level/);
  const textos = (await ok(J2.from('eventos_combate').select('texto'))).map((e) => e.texto).join('|');
  for (const t of ['Combate iniciado', 'dano de 2', 'cura de 3', 'envenenada', 'iniciativa 15', 'A ponte caiu.']) assert.ok(textos.includes(t), t);
});

test('dano: a mesma chave nunca aplica duas vezes', async () => {
  const chave = crypto.randomUUID();
  const vida = async () => (await um(M, 'participantes', partP)).vida_atual;
  const args = { p_id: partP, p_delta: -4, p_chave: chave };
  const antes = await vida();
  await erro(J1.rpc('ajustar_vida_unica', args), /Apenas o mestre/);
  await erro(anon.rpc('ajustar_vida_unica', args), /permission denied/);
  await Promise.all([1, 2, 3, 4, 5].map(() => ok(M.rpc('ajustar_vida_unica', args))));
  await ok(M.rpc('ajustar_vida_unica', args));
  assert.equal(await vida(), antes - 4);
  await erro(M.rpc('ajustar_vida_unica', { ...args, p_delta: -9 }), /já usada/);
  await erro(M.from('ajustes_vida').select('*'), /permission denied/);
  await erro(M.from('ajustes_vida').delete().eq('chave', chave), /permission denied/);
  await ok(M.rpc('ajustar_vida_unica', { ...args, p_delta: 4, p_chave: crypto.randomUUID() }));
  assert.equal(await vida(), antes);
});

test('sussurro: só o mestre lê e grava; dono, outro jogador, inativo e visitante não', async () => {
  const linha = (await ok(M.from('sussurros').insert({ personagem_id: p1, segredos: 'SEGREDO-DO-MESTRE' }).select().single()));
  const inativo = await conta('inativo@t.dev', 'Inativo');
  for (const c of [J1, J2, inativo]) {
    assert.deepEqual(await ok(c.from('sussurros').select('*')), []);
    await erro(c.from('sussurros').insert({ personagem_id: p2, segredos: 'x' }), /row-level/);
    await nada(c.from('sussurros').update({ segredos: 'x' }).eq('id', linha.id));
    await nada(c.from('sussurros').delete().eq('id', linha.id));
  }
  await erro(anon.from('sussurros').insert({ personagem_id: p2 }), /permission denied/);
  const junto = await ok(J1.from('personagens').select('*, sussurros(*)').eq('id', p1).single());
  assert.ok(!JSON.stringify(junto).includes('SEGREDO-DO-MESTRE'), 'vazou pela consulta aninhada');
  await ok(M.from('sussurros').update({ consequencias: 'volta depois' }).eq('id', linha.id).select());
  const lida = await um(M, 'sussurros', linha.id);
  assert.equal(lida.segredos, 'SEGREDO-DO-MESTRE');
  assert.equal(lida.versao, 2);
  const { rows } = await gw.banco.query(`select 1 from pg_publication_tables where tablename in ('sussurros','ajustes_vida')`);
  assert.equal(rows.length, 0);
});

test('combate: encerrado vira histórico imutável', async () => {
  await ok(M.rpc('remover_participante', { p_id: partM }));
  await erro(J1.rpc('encerrar_combate', { p_id: combate }), /Apenas o mestre/);
  await ok(M.rpc('encerrar_combate', { p_id: combate }));
  await ok(M.from('personagens').update({ vida_atual: 1 }).eq('id', p1).select());
  assert.equal((await um(J1, 'participantes', partP)).vida_atual, 25);
  await nada(M.from('participantes').update({ condicoes: 'x' }).eq('id', partP));
  await erro(M.rpc('ajustar_vida', { p_id: partP, p_delta: -1 }), /não está em combate/);
  await erro(M.from('eventos_combate').insert({ combate_id: combate, texto: 'tarde' }), /row-level/);
  await erro(M.from('combates').delete().eq('id', combate), /permission denied/);
  await ok(M.from('monstros').delete().eq('id', goblin).select());
  assert.equal((await ok(J1.from('participantes').select('*').eq('combate_id', combate))).length, 2);
});

test('dano: repetição depois do combate encerrado não muda nada', async () => {
  const chave = crypto.randomUUID();
  await erro(M.rpc('ajustar_vida_unica', { p_id: partP, p_delta: -1, p_chave: chave }), /não está em combate/);
  const { rows } = await gw.banco.query('select 1 from public.ajustes_vida where chave = $1', [chave]);
  assert.equal(rows.length, 0, 'falha não pode consumir a chave');
  const usada = (await gw.banco.query('select * from public.ajustes_vida limit 1')).rows[0];
  await ok(M.rpc('ajustar_vida_unica', { p_id: usada.participante_id, p_delta: usada.delta, p_chave: usada.chave }));
  assert.equal((await um(M, 'participantes', partP)).vida_atual, 25);
});

test('sussurro: excluir a ficha apaga o registro', async () => {
  await ok(M.from('sussurros').insert({ personagem_id: p2 }));
  await ok(M.from('personagens').delete().eq('id', p2).select());
  assert.equal((await ok(M.from('sussurros').select('*').eq('personagem_id', p2))).length, 0);
  p2 = await ok(M.rpc('criar_personagem', { p_dono: J2.id }));
});

test('rolagens: faixas, total, privacidade e imutabilidade', async () => {
  for (const d of [4, 6, 8, 10, 12, 20, 100]) {
    const r = await ok(J1.rpc('rolar', { p_dado: d, p_quantidade: 20, p_modificador: -3 }));
    assert.equal(r.resultados.length, 20);
    assert.ok(r.resultados.every((x) => x >= 1 && x <= d));
    assert.equal(r.total, r.resultados.reduce((a, b) => a + b) - 3);
    assert.equal(r.autor_nome, 'Ana');
    assert.ok(r.criado_em);
  }
  await erro(J1.rpc('rolar', { p_dado: 7 }), /inválido/);
  await erro(J1.rpc('rolar', { p_dado: 6, p_quantidade: 500 }), /1 a 20/);
  await erro(J1.rpc('rolar', { p_dado: 6, p_privada: true }), /Apenas o mestre/);
  await ok(M.rpc('rolar', { p_dado: 20, p_privada: true }));
  assert.equal((await ok(J2.from('rolagens').select('*'))).length, 7);
  assert.equal((await ok(M.from('rolagens').select('*'))).length, 8);
  await erro(J1.from('rolagens').insert({ autor_nome: 'x', dado: 20, modificador: 0, resultados: [20], total: 20 }), /permission denied/);
  await erro(J1.from('rolagens').delete().gt('id', 0), /permission denied/);
});

test('persistência: nova sessão vê os dados; desativado perde tudo', async () => {
  const volta = cliente();
  await ok(volta.auth.signInWithPassword({ email: 'j1@t.dev', password: 'senha-teste-1' }));
  assert.equal((await um(volta, 'personagens', p1)).nome, 'Aria');
  await ok(M.from('perfis').update({ ativo: false }).eq('id', J1.id).select());
  for (const t of ['personagens', 'itens', 'valores_campos', 'imagens', 'combates', 'participantes', 'rolagens']) {
    assert.equal((await ok(volta.from(t).select('*'))).length, 0, t);
  }
  await nada(volta.from('personagens').update({ nome: 'z' }).eq('id', p1));
});
