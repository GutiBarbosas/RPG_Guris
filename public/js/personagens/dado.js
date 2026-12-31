// D10 da ficha. O sorteio é feito no banco e fica no histórico de dados; a ficha não julga o resultado.
import { db, exec } from '../core/supabase.js';
import { h } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { fechar } from '../core/balao.js';

export function painelDado(id, ancora, executar = (alvo) => exec(db.rpc('rolar_ficha', { p_id: id, p_alvo: alvo }))) {
  const titulo = h('h3'), face = h('div', { className: 'face' }), conta = h('p', { role: 'status' });
  let alvo, rotulo, rodando = false;
  const fecharPainel = h('button', { type: 'button', onclick: () => { el.hidden = true; } }, 'Fechar');
  const denovo = h('button', { type: 'button', onclick: () => rolar(alvo, rotulo) }, 'Rolar de novo');
  const el = h('div', { className: 'dado', hidden: true }, titulo, face, conta, h('div', {}, denovo, fecharPainel));

  // O painel fica fora da ficha: fecha junto quando a ficha sai da tela.
  let relogio;
  function vigiar() {
    clearInterval(relogio);
    relogio = setInterval(() => { if (!ancora().offsetParent) { el.remove(); clearInterval(relogio); } }, 400);
  }

  async function rolar(novoAlvo, novoRotulo) {
    if (rodando) return;
    rodando = true; denovo.disabled = true;
    alvo = novoAlvo; rotulo = novoRotulo;
    denovo.hidden = alvo === 'atacar'; // ataque real é um por turno
    fechar();
    if (!el.isConnected) document.body.append(el);
    vigiar();
    el.hidden = false; titulo.textContent = rotulo; conta.textContent = 'Rolando…';
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
    face.classList.toggle('girando', !parado);
    const giro = setInterval(() => { if (!parado) face.textContent = 1 + Math.floor(Math.random() * 10); }, 80);
    try {
      const [r] = await Promise.all([executar(alvo),
        new Promise((ok) => setTimeout(ok, parado ? 0 : 700))]);
      if (r.pendente) { face.textContent = '…'; conta.textContent = r.mensagem; atualizar(); return; }
      face.textContent = r.resultados[0];
      conta.textContent = `${r.resultados[0]} ${r.modificador < 0 ? '−' : '+'} ${Math.abs(r.modificador)} = ${r.total}` + (r.mensagem ? ` · ${r.mensagem}` : '');
      atualizar();
    } catch (e) {
      face.textContent = '—'; conta.textContent = e.message;
    } finally {
      clearInterval(giro); face.classList.remove('girando'); rodando = false; denovo.disabled = false;
    }
  }
  return { rolar };
}
