import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo } from '../core/registro.js';
import { atualizar } from '../core/sync.js';
import { balao } from '../core/balao.js';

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
  let editavel = false, catalogo = [];
  const NOMES = { pv: 'Vida máxima', vigor: 'Vigor', def: 'Defesa', acerto: 'acerto', dano: 'dano', reducao: 'redução de dano', iniciativa: 'Iniciativa', cura: 'cura' };

  const criar = (item) => {
    const col = (rotulo, coluna, tipo) => [coluna, campo({ rotulo, tipo, valor: item[coluna],
      salvar: (b, n) => salvarCampo('itens', { id: item.id }, coluna, b, n) })];
    const campos = [col('Item', 'nome'), col('Qtd.', 'quantidade', 'number'), col('Descrição', 'descricao'), col('Equipado', 'equipado', 'checkbox')];
    const remover = botao('Remover', async () => {
      if (!confirm('Remover este item?')) return;
      await exec(db.from('itens').delete().eq('id', item.id)); atualizar();
    }, { className: 'perigo' });
    const linha = h('div', { className: 'linha cartao' }, campos.map(([, c]) => c.el), remover);
    let atual = item;
    balao(linha, `o item ${item.nome}`, () => {
      const e = catalogo.find((q) => q.id === atual.equipamento_id);
      const bonus = Object.entries(e?.bonus ?? {}).map(([k, v]) => `${v > 0 ? '+' : ''}${v} em ${NOMES[k] ?? k}`);
      return { titulo: atual.nome, blocos: e ? [[null, e.efeitos], bonus.length ? ['Enquanto equipado', bonus] : null,
        [null, atual.equipado ? 'Está equipado.' : 'Não está equipado: não conta.'], bonus.length ? [null, 'Entre itens, vale só o maior bônus de cada tipo.'] : null]
        : [[null, atual.descricao || 'Item comum, sem efeito nos números.']] };
    });
    return {
      el: linha,
      atualizar(i) {
        atual = i;
        campos.forEach(([coluna, c]) => { c.atualizar(i[coluna]); c.travar(!editavel); });
        remover.hidden = !editavel;
      },
    };
  };

  return {
    el,
    renderizar(itens, podeEditar, equipamentos) {
      catalogo = equipamentos;
      editavel = podeEditar;
      novo.hidden = !podeEditar;
      listar(itens, (i) => i.id, criar);
    },
  };
}
