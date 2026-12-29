import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo } from '../core/registro.js';
import { atualizar } from '../core/sync.js';

export function inventario(personagemId) {
  const corpo = h('div');
  const nome = h('input', { placeholder: 'Nome do item', maxLength: 100 });
  const qtd = h('input', { type: 'number', value: 1, min: 0, 'aria-label': 'Quantidade' });
  const novo = h('div', { className: 'linha' }, nome, qtd, botao('Adicionar item', async () => {
    if (!nome.value.trim()) throw new Error('Informe o nome do item.');
    await exec(db.from('itens').insert({ personagem_id: personagemId, nome: nome.value.trim(), quantidade: Number(qtd.value) || 0 }));
    nome.value = ''; qtd.value = 1; atualizar();
  }));
  const el = h('section', {}, h('h2', {}, 'Inventário e equipamentos'), corpo, novo);
  const listar = lista(corpo);
  let editavel = false;

  const criar = (item) => {
    const col = (rotulo, coluna, tipo) => [coluna, campo({ rotulo, tipo, valor: item[coluna],
      salvar: (b, n) => salvarCampo('itens', { id: item.id }, coluna, b, n) })];
    const campos = [col('Item', 'nome'), col('Qtd.', 'quantidade', 'number'), col('Descrição', 'descricao'), col('Equipado', 'equipado', 'checkbox')];
    const remover = botao('Remover', async () => {
      if (!confirm('Remover este item?')) return;
      await exec(db.from('itens').delete().eq('id', item.id)); atualizar();
    }, { className: 'perigo' });
    return {
      el: h('div', { className: 'linha cartao' }, campos.map(([, c]) => c.el), remover),
      atualizar(i) {
        campos.forEach(([coluna, c]) => { c.atualizar(i[coluna]); c.travar(!editavel); });
        remover.hidden = !editavel;
      },
    };
  };

  return {
    el,
    renderizar(itens, podeEditar) {
      editavel = podeEditar;
      novo.hidden = !podeEditar;
      listar(itens, (i) => i.id, criar);
    },
  };
}
