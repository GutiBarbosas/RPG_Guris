// Dado rolando sobre quem rolou e resultado do golpe. Só lê o que o banco gravou.
import { h } from '../core/dom.js';

export function painelMesa(palco, elementoDe) {
  const camada = h('div', { className: 'mesa-camada' });
  palco.append(camada);
  let combateId = null, visto = 0, fila = Promise.resolve();
  let pousou = Promise.resolve(); // resolve quando o último dado para: o golpe espera por isso

  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
  function colocar(el, p) {
    const alvo = elementoDe(p.id);
    const x = alvo ? alvo.offsetLeft / palco.clientWidth * 100 : 50;
    const y = alvo ? (alvo.offsetTop - alvo.offsetHeight) / palco.clientHeight * 100 : 40;
    Object.assign(el.style, { left: limitar(x, 10, 90) + '%', top: limitar(y, 12, 68) + '%' });
    camada.append(el);
    return el;
  }
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

  async function animar(rolagens, resultado, parou) {
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const usados = [];
    for (const r of rolagens) {
      const face = h('b', { className: 'mesa-d10' + (r.ataque ? '' : ' def') }, '?');
      const balao = colocar(h('div', { className: 'mesa-pop' }, h('span', {}, r.p.nome), face), r.p);
      usados.push(balao);
      if (!parado) {
        face.classList.add('girando');
        const giro = setInterval(() => { face.textContent = 1 + Math.floor(Math.random() * 10); }, 70);
        await esperar(950);
        clearInterval(giro); face.classList.remove('girando');
      }
      face.textContent = r.valor;
      face.classList.add('parou');
      if (r.valor === '10') face.classList.add('critico');
      if (r.valor === '1') face.classList.add('falha');
      balao.append(h('small', {}, r.total));
      if (!parado) await esperar(350);
    }
    parou();
    if (resultado) {
      const aviso = h('div', { className: 'mesa-resultado' }, resultado.texto);
      camada.append(aviso); usados.push(aviso);
      const el = elementoDe(resultado.alvo.id);
      if (el && !parado && /dano/.test(resultado.texto)) el.animate([{ marginLeft: '0' }, { marginLeft: '-8px' }, { marginLeft: '7px' }, { marginLeft: '0' }], 350);
    }
    await esperar(1500);
    usados.forEach((e) => e.remove());
  }

  // eventos chegam do mais novo para o mais antigo.
  function renderizar(combate, participantes, eventos) {
    if (!combate) { combateId = null; camada.replaceChildren(); return; }
    const maior = eventos[0]?.id ?? 0;
    if (combateId !== combate.id) { combateId = combate.id; visto = maior; return; }
    const novos = eventos.filter((e) => e.id > visto).reverse();
    visto = Math.max(visto, maior);
    const rolagens = [];
    for (const e of novos) {
      const m = e.texto.match(/^🎲 (.+?) · (.+): D10 \[(\d+)\] .* = (-?\d+)$/);
      const p = m && participantes.find((x) => x.nome === m[1]);
      if (p) rolagens.push({ p, valor: m[3], total: `${m[2].split(' contra ')[0]}: ${m[4]}`, ataque: !m[2].startsWith('Reação') });
    }
    if (!rolagens.length) return pousou;
    rolagens.sort((a, b) => b.ataque - a.ataque);
    let resultado = null;
    for (const e of novos) {
      const alvo = [...participantes].sort((a, b) => b.nome.length - a.nome.length).find((t) => e.texto.includes(` ataca ${t.nome}`));
      const fim = e.texto.match(/(?:\]|ataca [^:]+): ([^\]]*(?:dano|errou|FALHA CRÍTICA).*)$/)?.[1];
      if (alvo && fim) resultado = { alvo, texto: fim.split(' (')[0] };
    }
    let parou;
    pousou = new Promise((ok) => { parou = ok; });
    fila = fila.then(() => animar(rolagens, resultado, parou)).catch(() => {}).finally(parou);
    return pousou;
  }
  return { renderizar };
}
