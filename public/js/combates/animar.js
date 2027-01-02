// Animações da batalha: tocam o último lance gravado no combate.
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EFEITO = { espada: '╲', soco: '💥', tiro: '💥', fogo: '🔥', raio: '⚡', cura: '✚' };

export function animador(palco, lutadores) {
  let visto, combate, fila = Promise.resolve();
  // Posição do lutador em fração do palco (vale mesmo com a tela ampliada).
  const ponto = (el) => {
    const p = palco.getBoundingClientRect(), r = el.getBoundingClientRect();
    return { x: (r.x + r.width / 2 - p.x) / p.width, y: (r.y + r.height * 0.6 - p.y) / p.height };
  };
  async function efeito(em, texto, classe = '', ms = 600) {
    const s = document.createElement('span'), q = ponto(em);
    s.className = `fx-lance ${classe}`; s.textContent = texto;
    s.style.left = `${q.x * 100}%`; s.style.top = `${q.y * 100}%`;
    palco.append(s);
    await s.animate([{ scale: 0.4, opacity: 0 }, { scale: 1.2, opacity: 1, offset: 0.3 }, { translate: '0 -60%', opacity: 0 }], { duration: ms }).finished;
    s.remove();
  }
  const move = (el, passos, ms, fill = 'none') => el.animate(passos.map((t) => ({ translate: t })), { duration: ms, easing: 'ease-in-out', composite: 'add', fill });

  async function impacto(A, T, l) {
    if (l.res === 'errou') {
      move(T, ['0 0', `${ponto(T).x > ponto(A).x ? 60 : -60}px -25px`, '0 0'], 550);
      return efeito(T, 'ERROU', 'errou', 800);
    }
    if (l.res === 'defesa') efeito(T, '🛡', '', 700);
    if (l.res === 'critico') {
      efeito(T, 'CRÍTICO!', 'critico', 900);
      move(palco, ['0 0', '-9px 4px', '9px -4px', '-5px 0', '0 0'], 350);
    }
    T.animate([{ filter: 'brightness(4)' }, { filter: 'none' }], { duration: 300 });
    move(T, ['0 0', '10px 0', '-10px 0', '0 0'], 300);
    return efeito(T, EFEITO[l.tipo] ?? EFEITO.soco, l.tipo);
  }

  async function tocar(l) {
    const A = lutadores.get(l.ator)?.el, T = lutadores.get(l.alvo)?.el;
    if (!A || !T || !palco.getClientRects().length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (l.res === 'cura') return efeito(T, EFEITO.cura, 'cura', 900);
    if (l.tipo === 'tiro' || l.tipo === 'raio') {
      if (l.tipo === 'tiro') {
        const de = ponto(A), ate = ponto(T), s = document.createElement('span');
        s.className = 'fx-lance'; s.textContent = '●';
        palco.append(s);
        await s.animate([{ left: `${de.x * 100}%`, top: `${de.y * 100}%` }, { left: `${ate.x * 100}%`, top: `${ate.y * 100}%` }], { duration: 300 }).finished;
        s.remove();
      }
      return impacto(A, T, l);
    }
    const a = ponto(A), t = ponto(T);
    const dx = (t.x - a.x) * palco.clientWidth + (a.x < t.x ? -0.08 : 0.08) * palco.clientWidth;
    const ida = move(A, ['0 0', `${dx}px ${(t.y - a.y) * palco.clientHeight}px`], 280, 'forwards');
    await ida.finished;
    const golpe = impacto(A, T, l);
    await espera(280);
    ida.reverse();
    await Promise.all([golpe, ida.finished]);
    ida.cancel();
  }

  return (atual, dados) => {
    const l = atual.lance;
    // Ao abrir ou trocar de combate não repete o lance antigo.
    if (combate !== atual.id) { combate = atual.id; visto = l?.n ?? 0; return; }
    if (!l || l.n <= visto) return;
    visto = l.n;
    fila = fila.then(() => dados).then(() => tocar(l)).catch(() => {});
  };
}
