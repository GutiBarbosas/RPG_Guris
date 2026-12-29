import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo, Conflito } from '../core/registro.js';
import { atualizar } from '../core/sync.js';

/** Administração (mestre): criar, editar, remover e liberar campos. */
export function painelCampos() {
  const corpo = h('div');
  const nome = h('input', { placeholder: 'Nome do novo campo', maxLength: 60 });
  const tipo = h('select', { 'aria-label': 'Tipo' }, h('option', { value: 'texto' }, 'Texto'), h('option', { value: 'numero' }, 'Número'));
  const el = h('details', {}, h('summary', {}, 'Campos personalizados'), corpo,
    h('div', { className: 'linha' }, nome, tipo, botao('Criar campo', async () => {
      if (!nome.value.trim()) throw new Error('Informe o nome do campo.');
      await exec(db.from('campos_personalizados').insert({ nome: nome.value.trim(), tipo: tipo.value }));
      nome.value = ''; atualizar();
    })));
  const listar = lista(corpo);
  return {
    el,
    renderizar(defs) {
      listar(defs, (d) => d.id, (d) => {
        const col = (rotulo, coluna, t) => [coluna, campo({ rotulo, tipo: t, valor: d[coluna],
          salvar: (b, n) => salvarCampo('campos_personalizados', { id: d.id }, coluna, b, n) })];
        const cs = [col('Nome', 'nome'), col('Descrição', 'descricao'), col('Jogador pode editar', 'jogador_edita', 'checkbox')];
        const remover = botao('Remover campo', async () => {
          if (!confirm('Remover o campo apaga o valor dele em TODAS as fichas. Continuar?')) return;
          await exec(db.from('campos_personalizados').delete().eq('id', d.id)); atualizar();
        }, { className: 'perigo' });
        return {
          el: h('div', { className: 'linha cartao' }, cs.map(([, c]) => c.el),
            h('span', {}, d.tipo === 'numero' ? 'Número' : 'Texto'), remover),
          atualizar: (n) => cs.forEach(([coluna, c]) => c.atualizar(n[coluna])),
        };
      });
    },
  };
}

async function salvarValor(personagemId, campoId, base, novo) {
  const chave = { personagem_id: personagemId, campo_id: campoId };
  const existe = await exec(db.from('valores_campos').select('valor').match(chave).maybeSingle());
  if (!existe) {
    if (base !== '') throw new Conflito('');
    try { await exec(db.from('valores_campos').insert({ ...chave, valor: novo })); return novo; }
    catch (e) { if (e.code !== '23505') throw e; }
  }
  return salvarCampo('valores_campos', chave, 'valor', base, novo);
}

/** Valores dos campos personalizados dentro de uma ficha. */
export function camposDaFicha(personagemId, ehMestre) {
  const corpo = h('div', { className: 'grade' });
  const el = h('section', {}, h('h2', {}, 'Outros campos'), corpo);
  const listar = lista(corpo);
  let mapa = new Map();
  return {
    el,
    renderizar(defs, valores) {
      el.hidden = defs.length === 0;
      mapa = new Map(valores.map((v) => [v.campo_id, v.valor]));
      listar(defs, (d) => d.id, (d) => {
        const c = campo({ rotulo: d.nome, valor: mapa.get(d.id) ?? '',
          props: d.tipo === 'numero' ? { inputMode: 'decimal' } : {},
          salvar: (b, n) => salvarValor(personagemId, d.id, b, d.tipo === 'numero' ? n.trim().replace(',', '.') : n) });
        const ajuda = h('div', { className: 'suave' });
        const rot = c.el.querySelector('span');
        return {
          el: h('div', {}, c.el, ajuda),
          atualizar(def) {
            rot.textContent = def.nome;
            ajuda.textContent = def.descricao;
            c.atualizar(mapa.get(def.id) ?? '');
            c.travar(!ehMestre && !def.jogador_edita);
          },
        };
      });
    },
  };
}
