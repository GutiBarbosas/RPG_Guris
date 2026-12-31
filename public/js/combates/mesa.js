// Sobre a cena: nome e vida de cada um, popup do dado em quem rolou e histórico. Só lê o que o banco gravou.
import { h } from '../core/dom.js';

export function painelMesa(palco, pecas) {
  const camada = h('div', { className: 'mesa-camada' });
  const times = h('div', { className: 'janela-ff times' });
  const hist = h('ul', { className: 'janela-ff hist', ariaLive: 'polite' });
  palco.append(camada);
  let combateId = null, visto = 0, gente = [], fila = Promise.resolve();

  const pecaDe = (p) => [...pecas.values()].find((i) => (i.peca?.quem || i.peca?.nome) === p.nome && i.isConnected);
  function ponto(p) {
    const img = pecaDe(p);
    return img ? { x: (img.offsetLeft + img.offsetWidth / 2) / palco.clientWidth * 100, y: img.offsetTop / palco.clientHeight * 100 }
      : { x: p.tipo === 'personagem' ? 18 : 82, y: 40 };
  }
  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
  function colocar(el, p, dy = 0) {
    const { x, y } = ponto(p);
    Object.assign(el.style, { left: limitar(x, 10, 90) + '%', top: limitar(y + dy, 0, 68) + '%' });
    camada.append(el);
    return el;
  }
  function nomes() {
    camada.querySelectorAll('.mesa-nome').forEach((e) => e.remove());
    for (const p of gente) if (pecaDe(p)) colocar(h('span', { className: 'mesa-nome' }, `${p.nome} ${p.vida_atual}/${p.vida_max}`), p, -8);
  }
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

  async function animar(rolagens, resultado) {
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const usados = [];
    for (const r of rolagens) {
      const face = h('b', { className: 'mesa-d10' + (r.ataque ? '' : ' def') }, '?');
      const balao = colocar(h('div', { className: 'mesa-pop' }, h('span', {}, r.p.nome), face), r.p);
      usados.push(balao);
      if (!parado) {
        face.classList.add('girando');
        const giro = setInterval(() => { face.textContent = 1 + Math.floor(Math.random() * 10); }, 70);
        await esperar(800);
        clearInterval(giro); face.classList.remove('girando');
      }
      face.textContent = r.valor;
      if (r.valor === '10') face.classList.add('critico');
      if (r.valor === '1') face.classList.add('falha');
      balao.append(h('small', {}, r.total));
    }
    if (resultado) {
      const aviso = h('div', { className: 'mesa-resultado' }, resultado.texto);
      camada.append(aviso); usados.push(aviso);
      const img = pecaDe(resultado.alvo);
      if (img && !parado && /dano/.test(resultado.texto)) img.animate([{ translate: '0' }, { translate: '-8px 3px' }, { translate: '7px -3px' }, { translate: '0' }], 350);
    }
    await esperar(1800);
    usados.forEach((e) => e.remove());
  }

  // eventos chegam do mais novo para o mais antigo.
  function renderizar(combate, participantes, eventos) {
    times.hidden = hist.hidden = !combate;
    if (!combate) { combateId = null; gente = []; camada.replaceChildren(); return; }
    gente = participantes;
    const lado = (tipo, titulo) => h('div', {}, h('strong', {}, titulo), participantes.filter((p) => (p.tipo === 'personagem') === tipo)
      .map((p) => h('p', { className: p.id === combate.vez ? 'vez' : '' }, h('span', {}, p.nome), h('span', {}, `PV ${p.vida_atual}/${p.vida_max}`))));
    times.replaceChildren(lado(true, 'Grupo'), lado(false, 'Inimigos'));
    hist.replaceChildren(...eventos.slice(0, 30).map((e) => h('li', {}, e.texto)));
    nomes();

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
    if (!rolagens.length) return;
    rolagens.sort((a, b) => b.ataque - a.ataque);
    let resultado = null;
    for (const e of novos) {
      const alvo = [...participantes].sort((a, b) => b.nome.length - a.nome.length).find((t) => e.texto.includes(` ataca ${t.nome}`));
      const fim = e.texto.match(/(?:\]|ataca [^:]+): ([^\]]*(?:dano|errou|FALHA CRÍTICA).*)$/)?.[1];
      if (alvo && fim) resultado = { alvo, texto: fim.split(' (')[0] };
    }
    fila = fila.then(() => animar(rolagens, resultado)).catch(() => {});
  }
  return { times, hist, renderizar, nomes };
}
