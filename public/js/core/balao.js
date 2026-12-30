// Balão explicativo: passa o mouse (computador), toca no "?" (celular) ou foca pelo teclado.
import { h } from './dom.js';

let caixa = null, dono = null, fixo = false, posicao = 0;

function montar() {
  if (caixa) return;
  caixa = h('div', { className: 'balao', id: 'balao', hidden: true });
  caixa.setAttribute('role', 'tooltip');
  document.body.append(caixa);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
  document.addEventListener('pointerdown', (e) => { if (dono && !dono.contains(e.target) && !caixa.contains(e.target)) fechar(); });
  // Fecha só se o elemento saiu do lugar (o aviso de rolagem pode chegar depois de o balão já ter aberto).
  window.addEventListener('scroll', () => { if (dono && Math.abs(dono.getBoundingClientRect().top - posicao) > 4) fechar(); }, { passive: true });
  window.addEventListener('resize', () => fechar());
}

export function fechar() {
  if (!caixa) return;
  caixa.hidden = true; dono = null; fixo = false;
}

function abrir(alvo) {
  montar();
  const d = alvo.dica?.();
  if (!d) return fechar();
  dono = alvo;
  caixa.replaceChildren(h('strong', {}, d.titulo), ...d.blocos.filter(Boolean).map(([rotulo, texto]) =>
    h('div', {}, rotulo ? h('span', {}, rotulo) : null, [texto].flat().map((t) => h('p', {}, t)))));
  caixa.hidden = false;
  const r = alvo.getBoundingClientRect(), b = caixa.getBoundingClientRect();
  const largura = document.documentElement.clientWidth, altura = window.innerHeight;
  const esquerda = Math.max(8, Math.min(r.left + r.width / 2 - b.width / 2, largura - b.width - 8));
  const abaixo = r.bottom + 8;
  const topo = abaixo + b.height <= altura - 8 ? abaixo : Math.max(8, r.top - b.height - 8);
  caixa.style.left = `${esquerda}px`;
  caixa.style.top = `${topo}px`;
  posicao = r.top;
}

/**
 * Liga um balão a um elemento. "conteudo" é lido na hora de abrir, então sempre mostra o valor atual.
 * Pode ser chamada de novo para o mesmo elemento: só troca o conteúdo.
 */
export function balao(alvo, nome, conteudo, { interrogacao = true, onde = alvo } = {}) {
  alvo.dica = conteudo;
  if (alvo.temBalao) { if (dono === alvo) abrir(alvo); return; }
  alvo.temBalao = true;
  alvo.classList.add('tem-balao');
  alvo.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !fixo) abrir(alvo); });
  alvo.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && dono === alvo && !fixo) fechar(); });
  alvo.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible') && !e.target.matches('input,textarea,select')) abrir(alvo); });
  alvo.addEventListener('focusout', () => { if (dono === alvo && !fixo) fechar(); });
  if (!interrogacao) return;
  const botao = h('button', { type: 'button', className: 'ajuda' }, '?');
  botao.setAttribute('aria-label', `Explicar ${nome}`);
  botao.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (dono === alvo && fixo) return fechar();
    abrir(alvo); fixo = dono === alvo;
  });
  onde.append(botao);
}
