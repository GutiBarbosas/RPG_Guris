// Encerramento do combate com recompensa (somente mestre).
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

export function painelEncerrar() {
  const xp = h('input', { type: 'number', min: 0, value: 0 });
  const dinheiro = h('input', { type: 'number', min: 0, value: 0 });
  const item = h('select', { 'aria-label': 'Item de recompensa' }, h('option', { value: '' }, 'Nenhum item'));
  const quem = h('div', { className: 'grade' });
  let combateId = null, itensDe = null, assinatura = '';

  const limpar = () => { xp.value = 0; dinheiro.value = 0; item.value = ''; };
  const el = h('details', { className: 'cartao' }, h('summary', {}, 'Encerrar combate e dar recompensa'),
    h('div', { className: 'linha' },
      h('label', { className: 'campo' }, h('span', {}, 'XP para cada'), xp),
      h('label', { className: 'campo' }, h('span', {}, 'Dinheiro para cada'), dinheiro),
      h('label', { className: 'campo' }, h('span', {}, 'Item para cada'), item)),
    h('p', { className: 'suave' }, 'Quem recebe:'), quem,
    botao('Encerrar combate', async () => {
      if (!confirm('Encerrar o combate? Ele fica no histórico e não pode ser reaberto.')) return;
      await exec(db.rpc('encerrar_com_recompensa', { p_combate: combateId,
        p_personagens: [...quem.querySelectorAll('input:checked')].map((e) => e.value),
        p_xp: Number(xp.value) || 0, p_dinheiro: Number(dinheiro.value) || 0, p_equipamento: item.value || null }));
      limpar(); atualizar();
    }, { className: 'perigo' }));

  return {
    el,
    async renderizar(combate, participantes) {
      if (itensDe === null) {
        itensDe = await exec(db.from('equipamentos').select('id,nome').order('nome'));
        item.append(...itensDe.filter((e) => e.id !== 'desarmado').map((e) => h('option', { value: e.id }, e.nome)));
      }
      const herois = participantes.filter((p) => p.personagem_id);
      const nova = JSON.stringify([combate.id, herois.map((p) => [p.personagem_id, p.nome])]);
      if (nova === assinatura) return;
      assinatura = nova;
      if (combate.id !== combateId) { combateId = combate.id; limpar(); el.open = false; }
      const antes = new Map([...quem.querySelectorAll('input')].map((e) => [e.value, e.checked]));
      quem.replaceChildren(...herois.map((p) => h('label', { className: 'marcar' },
        h('input', { type: 'checkbox', value: p.personagem_id, checked: antes.get(p.personagem_id) ?? true }), p.nome)));
    },
  };
}
