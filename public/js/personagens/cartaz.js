// Cartaz de procurado, trilha de níveis e os lançamentos do mestre.
import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo } from '../core/registro.js';
import { atualizar } from '../core/sync.js';
import { balao } from '../core/balao.js';
import { GANHOS, textoPremio, sinal } from './explicar.js';
import { ATRIBUTOS } from '../regras/regras.js';

const berries = (n) => `฿ ${Number(n).toLocaleString('pt-BR')}`;
const ALVOS = [...ATRIBUTOS, ['pv', 'Vida máxima'], ['vigor', 'Vigor'], ['def', 'Defesa'], ['iniciativa', 'Iniciativa']];

export function cartazProcurado(imagem) {
  const nome = h('em'), alcunha = h('small'), valor = h('strong');
  const vazio = h('span', {}, 'Imagem do seu pirata');
  const el = h('div', { className: 'cartaz', tabIndex: 0 }, h('b', {}, 'PROCURADO'),
    h('div', { className: 'foto' }, vazio, imagem), h('i', {}, 'VIVO OU MORTO'), nome, alcunha, valor);
  // A imagem chega depois; o aviso some quando ela aparece.
  new MutationObserver(() => { vazio.hidden = !imagem.hidden; }).observe(imagem, { attributes: true, attributeFilter: ['hidden'] });
  return {
    el,
    atualizar(p, historico) {
      nome.textContent = p.nome;
      alcunha.textContent = p.alcunha ? `“${p.alcunha}”` : '';
      valor.textContent = `${berries(p.recompensa ?? 0)} -`;
      balao(el, 'a recompensa', () => ({ titulo: `Recompensa ${berries(p.recompensa ?? 0)}`, blocos: [
        [null, 'Quanto a sua cabeça vale. O mestre atualiza conforme a aventura.'],
        ['De onde vem', historico.length
          ? historico.map((r) => `${r.valor > 0 ? '+' : '−'}${berries(Math.abs(r.valor))}: ${r.motivo}`)
          : 'Nenhum feito registrado ainda.']] }));
    },
  };
}

export function trilhaNiveis() {
  const el = h('div', { className: 'trilha' });
  const niveis = Array.from({ length: 20 }, (_, i) => h('button', { type: 'button' }, String(i + 1)));
  el.append(...niveis);
  return {
    el,
    atualizar(p, cat) {
      el.hidden = p.sistema !== 'd10';
      niveis.forEach((b, i) => {
        const n = i + 1;
        b.className = n < p.nivel ? 'feito' : n === p.nivel ? 'atual' : '';
        const habs = cat.habilidades.filter((x) => x.nivel === n && ((x.origem === 'classe' && x.dono === p.classe_id)
          || x.origem === 'tecnica' || (x.origem === 'raca' && x.dono === p.raca_id) || (x.origem === 'fruta' && x.dono === p.fruta_id)));
        balao(b, `o nível ${n}`, () => ({ titulo: `Nível ${n}${n <= p.nivel ? ' ✔' : ''}`, blocos: [
          GANHOS[n] ? ['Você ganha', GANHOS[n]] : [null, 'O começo da jornada.'],
          textoPremio(cat, n) ? [null, textoPremio(cat, n)] : null,
          habs.length ? ['Habilidades', habs.map((x) => `${x.nome}: ${x.descricao}`)] : null] }), { interrogacao: false });
      });
    },
  };
}

export function controlesMestre(id) {
  let dados;
  const alcunha = campo({ rotulo: 'Alcunha', valor: '', confirmar: true, props: { maxLength: 60 },
    salvar: (b, n) => salvarCampo('personagens', { id }, 'alcunha', b, n) });

  const valor = h('input', { type: 'number', step: 1000000, placeholder: 'Ex.: 10000000', 'aria-label': 'Aumento da recompensa' });
  const feito = h('input', { maxLength: 200, placeholder: 'Motivo: venceu um capitão', 'aria-label': 'Motivo da recompensa' });
  const publicar = botao('Mudar recompensa', async () => {
    await exec(db.rpc('mudar_recompensa', { p_id: id, p_valor: Math.trunc(Number(valor.value)), p_motivo: feito.value }));
    valor.value = ''; feito.value = ''; atualizar();
  });

  const alvo = h('select', { 'aria-label': 'Onde vai o bônus' }, ALVOS.map(([v, t]) => h('option', { value: v }, t)));
  const quanto = h('input', { type: 'number', value: 1, min: -10, max: 10, 'aria-label': 'Valor do bônus' });
  const porque = h('input', { maxLength: 200, placeholder: 'Motivo: treinou com um espadachim', 'aria-label': 'Motivo do bônus' });
  const lancar = botao('Lançar bônus', async () => {
    if (!porque.value.trim()) throw new Error('Informe o motivo.');
    await exec(db.from('bonus_mestre').insert({ personagem_id: id, chave: alvo.value, valor: Math.trunc(Number(quanto.value)), motivo: porque.value.trim() }));
    porque.value = ''; atualizar();
  });
  const ativos = h('div');
  const listar = lista(ativos);

  const el = h('div', {}, alcunha.el,
    h('h3', {}, 'Recompensa'), h('div', { className: 'linha' }, valor, feito, publicar),
    h('p', { className: 'suave' }, 'Para diminuir, use um número negativo.'),
    h('h3', {}, 'Bônus com motivo'), h('div', { className: 'linha' }, alvo, quanto, porque, lancar), ativos);
  return {
    el,
    atualizar(p, bonus) {
      dados = p;
      alcunha.atualizar(dados.alcunha ?? '');
      lancar.disabled = p.sistema !== 'd10';
      listar(bonus, (b) => b.id, (b) => {
        const linha = h('div', { className: 'linha cartao' },
          h('span', {}, `${sinal(b.valor)} ${ALVOS.find(([k]) => k === b.chave)?.[1]}: ${b.motivo}`),
          botao('Remover', async () => {
            if (!confirm('Remover este bônus?')) return;
            await exec(db.from('bonus_mestre').delete().eq('id', b.id)); atualizar();
          }, { className: 'perigo' }));
        return { el: linha, atualizar() {} };
      });
    },
  };
}
