// Popup de dados da aba Combate. O sorteio e o registro são feitos no banco (rolar_combate).
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

export function popupDado(ehMestre) {
  const lados = h('input', { type: 'number', value: 10, min: 2, max: 1000 });
  const qtd = h('input', { type: 'number', value: 1, min: 1, max: 20 });
  const mod = h('input', { type: 'number', value: 0, min: -1000, max: 1000 });
  const motivo = h('input', { placeholder: 'Ex.: percepção', maxLength: 80 });
  const privada = h('input', { type: 'checkbox' });
  const resultado = h('p', { role: 'status', className: 'popup-resultado' });
  const formula = h('p', { className: 'suave' });

  const faces = [4, 6, 8, 10, 12, 20, 100].map((d) =>
    h('button', { type: 'button', onclick: () => { lados.value = d; mostrar(); } }, 'D' + d));
  function mostrar() {
    const m = Number(mod.value) || 0;
    faces.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === 'D' + lados.value)));
    formula.textContent = `${qtd.value || 1}D${lados.value || '?'}${m ? (m > 0 ? ' + ' : ' − ') + Math.abs(m) : ''}`;
  }
  [lados, qtd, mod].forEach((c) => c.addEventListener('input', mostrar));
  const somar = (n) => h('button', { type: 'button', onclick: () => {
    mod.value = Math.max(-1000, Math.min(1000, (Number(mod.value) || 0) + n)); mostrar();
  } }, n > 0 ? '+' + n : '−' + -n);
  const rotulo = (texto, el) => h('label', { className: 'campo' }, h('span', {}, texto), el);

  const rolar = botao('Rolar', async () => {
    const [d, q, m] = [lados, qtd, mod].map((c) => Number(c.value));
    if (![d, q, m].every(Number.isInteger)) throw new Error('Use apenas números inteiros.');
    resultado.textContent = 'Rolando…';
    try {
      const r = await exec(db.rpc('rolar_combate', { p_dado: d, p_quantidade: q, p_modificador: m,
        p_motivo: motivo.value, p_privada: privada.checked }));
      resultado.textContent = `[${r.resultados.join(', ')}] = ${r.total}`;
      atualizar();
    } catch (e) { resultado.textContent = ''; throw e; }
  }, { className: 'popup-rolar' });

  const janela = h('dialog', { className: 'popup-dado', 'aria-label': 'Rolar dados' },
    h('h3', {}, 'Rolar dados'),
    h('div', { className: 'faces' }, faces),
    h('div', { className: 'trio' }, rotulo('Lados', lados), rotulo('Quantidade', qtd), rotulo('Modificador', mod)),
    h('div', { className: 'faces' }, [-5, -2, -1, 1, 2, 5].map(somar),
      h('button', { type: 'button', onclick: () => { mod.value = 0; mostrar(); } }, 'Zerar')),
    rotulo('Motivo (opcional)', motivo),
    ehMestre ? h('label', { className: 'marcar' }, privada, 'Privada (não aparece nos acontecimentos)') : null,
    formula, resultado,
    h('div', { className: 'faces' }, rolar,
      h('button', { type: 'button', onclick: () => janela.close() }, 'Fechar')));

  const abrir = h('button', { type: 'button', className: 'abrir-dado', onclick: () => {
    resultado.textContent = ''; mostrar(); janela.showModal();
  } }, '🎲 Rolar dados');

  return { el: h('div', {}, abrir, janela) };
}
