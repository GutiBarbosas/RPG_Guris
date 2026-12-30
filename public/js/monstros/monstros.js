// Cadastro de monstros (somente mestre).
import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo, salvarVidaMax } from '../core/registro.js';
import { miniatura, seletorImagem } from '../core/imagens.js';
import { atualizar } from '../core/sync.js';

const COLUNAS = [['nome', 'Nome'], ['vida_atual', 'Vida atual', 'number'], ['vida_max', 'Vida máxima', 'number'],
  ['defesa', 'Defesa', 'number'], ['ataque', 'Ataque (anotação)'], ['dano', 'Dano (anotação)'],
  ['bonus_ataque', 'Bônus de ataque D10', 'number'], ['dano_base', 'Dano fixo', 'number'], ['resistencia', 'Resistência/iniciativa', 'number'], ['descricao', 'Descrição (pública no combate)', 'textarea'],
  ['habilidades', 'Habilidades (privado)', 'textarea'], ['observacoes', 'Observações (privado)', 'textarea']];

export function painelMonstros() {
  const corpo = h('div');
  const nome = h('input', { placeholder: 'Nome do novo monstro', maxLength: 80 });
  const resumo = h('summary', {}, 'Monstros');
  const el = h('details', {}, resumo, corpo, h('div', { className: 'linha' }, nome, botao('Cadastrar monstro', async () => {
    if (!nome.value.trim()) throw new Error('Informe o nome do monstro.');
    await exec(db.from('monstros').insert({ nome: nome.value.trim() }));
    nome.value = ''; atualizar();
  })));
  const listar = lista(corpo);

  const criar = (m) => {
    const imagem = miniatura();
    const cs = COLUNAS.map(([coluna, rotulo, tipo]) => [coluna, campo({ rotulo, tipo, valor: m[coluna],
      salvar: (b, n) => (coluna === 'vida_max' ? salvarVidaMax('monstros', m.id, b, n)
        : salvarCampo('monstros', { id: m.id }, coluna, b, n)) })]);
    const titulo = h('summary', {}, m.nome);
    const enviar = seletorImagem(async (id) => {
      const atual = await exec(db.from('monstros').select('imagem_id').eq('id', m.id).single());
      await salvarCampo('monstros', { id: m.id }, 'imagem_id', atual.imagem_id, id);
      atualizar();
    });
    const remover = botao('Excluir monstro', async () => {
      if (!confirm('Excluir o cadastro? Combates já registrados são mantidos.')) return;
      await exec(db.from('monstros').delete().eq('id', m.id)); atualizar();
    }, { className: 'perigo' });
    return {
      el: h('details', { className: 'cartao' }, titulo, imagem.el, enviar, h('div', { className: 'grade' }, cs.map(([, c]) => c.el)), remover),
      atualizar(n) {
        titulo.textContent = `${n.nome} — vida ${n.vida_atual}/${n.vida_max}`;
        cs.forEach(([coluna, c]) => c.atualizar(n[coluna]));
        imagem.mostrar(n.imagem_id);
      },
    };
  };

  return {
    el,
    renderizar(monstros) {
      resumo.textContent = `Monstros (${monstros.length})`;
      listar(monstros, (m) => m.id, criar);
    },
  };
}
