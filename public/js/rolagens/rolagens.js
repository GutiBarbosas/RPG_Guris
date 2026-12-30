// Dados: o sorteio acontece no banco (função "rolar"), ninguém escolhe o resultado.
import { db, exec } from '../core/supabase.js';
import { h, botao, quando } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

export function painelRolagens(ehMestre) {
  const dado = h('select', { 'aria-label': 'Dado' }, [4, 6, 8, 10, 12, 20, 100].map((d) => h('option', { value: d, selected: d === 10 }, 'D' + d)));
  const qtd = h('input', { type: 'number', value: 1, min: 1, max: 20 });
  const mod = h('input', { type: 'number', value: 0, min: -1000, max: 1000 });
  const privada = h('input', { type: 'checkbox' });
  const ultimo = h('p', { role: 'status' });
  const historico = h('ul', { className: 'historico' });
  const texto = (r) => `${r.resultados.length}D${r.dado} [${r.resultados.join(', ')}]` +
    `${r.modificador ? (r.modificador > 0 ? ' + ' : ' − ') + Math.abs(r.modificador) : ''} = ${r.total}`;
  const el = h('section', {}, h('h2', {}, 'Dados'),
    h('div', { className: 'linha' },
      h('label', { className: 'campo' }, h('span', {}, 'Dado'), dado),
      h('label', { className: 'campo' }, h('span', {}, 'Quantidade'), qtd),
      h('label', { className: 'campo' }, h('span', {}, 'Modificador'), mod),
      ehMestre ? h('label', { className: 'marcar' }, privada, 'Privada') : null,
      botao('Rolar', async () => {
        const r = await exec(db.rpc('rolar', { p_dado: Number(dado.value), p_quantidade: Number(qtd.value),
          p_modificador: Number(mod.value), p_privada: privada.checked }));
        ultimo.textContent = `Seu resultado: ${texto(r)}`;
        atualizar();
      })),
    ultimo, h('h3', {}, 'Histórico'), historico);
  let assinatura = '';
  return {
    el,
    async renderizar() {
      const linhas = await exec(db.from('rolagens').select('*').order('id', { ascending: false }).limit(100));
      const nova = `${linhas.length}:${linhas[0]?.id}`;
      if (nova === assinatura) return;
      assinatura = nova;
      historico.replaceChildren(...linhas.map((r) => h('li', {},
        h('strong', {}, r.autor_nome), `: ${texto(r)}${r.descricao ? ' — ' + r.descricao : ''}${r.privada ? ' (privada)' : ''} `,
        h('span', { className: 'suave' }, quando(r.criado_em)))));
    },
  };
}
