// Aba Talentos: árvore em pixel art. As regras são conferidas no banco (027_talentos.sql).
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

// x, y e metade do lado de cada posição da árvore
const P = [[100,530,25],[50,440,18],[150,440,18],[50,340,25],[150,340,25],[40,230,18],[100,230,18],[160,230,18],[50,110,27],[150,110,27]];
const COR = { forca: '#ff3b3b', muralha: '#ffcc2f', bando: '#2fe87a' };
const NOME = { dano: 'de dano', pv: 'PV', acerto: 'de acerto', iniciativa: 'de iniciativa', def: 'de DEF', reducao: 'de redução de dano', vigor: 'de Vigor', cura: 'de cura' };
const ICO = {
  dano: '.......##/......###/.....###./#...###../##.###.../.####..../..##...../.####..../##..##...',
  pv: '........./.##...##./####.####/#########/#########/.#######./..#####../...###.../....#....',
  acerto: '..#####../.#.....#./#..###..#/#.#...#.#/#.#.#.#.#/#.#...#.#/#..###..#/.#.....#./..#####..',
  iniciativa: '.....###./....###../...###.../..######./.....##../....##.../...##..../..##...../..#......',
  def: '#########/#########/####.####/###...###/####.####/.#######./..#####../...###.../....#....',
  reducao: '#########/#.......#/#.#####.#/#.#####.#/#.#####.#/.#.###.#./..#.#.#../...#.#.../....#....',
  vigor: '....#..../...##..../...###.../.#.####../.######../###.####./##...###./.#...##../..####...',
  cura: '...###.../...###.../...###.../#########/#########/#########/...###.../...###.../...###...',
  golpe: '....#..../....#..../...###.../#########/.#######./..#####../..#####../.###.###./.#.....#.',
};
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, atr, ...filhos) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atr)) el.setAttribute(k, v);
  el.append(...filhos);
  return el;
};
const quad = (x, y, r) => `M${x-r+5} ${y-r}H${x+r-5}v5h5V${y+r-5}h-5v5H${x-r+5}v-5h-5V${y-r+5}h5Z`;
const efeito = (e) => Object.entries(e).map(([k, v]) => (k === 'golpe' ? `golpe novo: ${v}` : `+${v} ${NOME[k]} por ponto`)).join(', ');

let audio;
const lerSom = () => { try { return localStorage.getItem('talentos-som') !== 'nao'; } catch { return true; } };
function bip(notas) {
  if (!lerSom()) return;
  try {
    audio ??= new AudioContext();
    notas.forEach((f, i) => {
      const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + i * 0.07;
      o.type = 'square'; o.frequency.value = f; v.gain.value = 0.04;
      o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.07);
    });
  } catch { /* sem áudio */ }
}

export function talentos(id, ehMestre) {
  let lista = [], feitos = {}, novos = [], p, assinatura = '';
  const resumo = h('p'), caminhos = h('div', { className: 'n-caminhos' }), arvores = h('div', { className: 'tal-colunas' }), pontos = h('b', { className: 'tal-pontos' });
  const msg = h('p', { className: 'tal-msg', role: 'status' }, 'Comece pelo bloco de baixo.');
  const meus = () => lista.filter((t) => ['forca', 'muralha', 'bando', p.classe_id].includes(t.arvore));
  const qtd = (t) => (feitos[t.id] || 0) + novos.filter((n) => n === t.id).length;
  const livres = () => p.nivel - 1 - meus().reduce((a, t) => a + qtd(t), 0);
  const trava = (t) => {
    if (t.pais.length && !meus().some((a) => a.arvore === t.arvore && t.pais.includes(a.pos) && qtd(a) === a.maximo)) return 'complete um talento ligado abaixo';
    return p.nivel < t.nivel_min ? `precisa do nível ${t.nivel_min}` : '';
  };
  const confirmar = botao('Confirmar escolhas', async () => {
    if (!novos.length || !confirm('Confirmar? Depois só o mestre pode redistribuir.')) return;
    await exec(db.rpc('gastar_talentos', { p_id: id, p_lista: novos }));
    novos = []; msg.textContent = 'Talentos confirmados!'; bip([523, 659, 784, 1047]); atualizar();
  });
  const desfazer = botao('Desfazer não confirmados', () => { novos = []; msg.textContent = 'Escolhas desfeitas.'; desenhar(); });
  const som = botao(`Som: ${lerSom() ? 'ligado' : 'desligado'}`, () => {
    const ligar = !lerSom();
    try { localStorage.setItem('talentos-som', ligar ? 'sim' : 'nao'); } catch { /* sem armazenamento */ }
    som.textContent = `Som: ${ligar ? 'ligado' : 'desligado'}`;
  });
  const zerar = ehMestre ? botao('Redistribuir (mestre)', async () => {
    if (!confirm('Devolver todos os pontos de talento deste personagem?')) return;
    await exec(db.rpc('zerar_talentos', { p_id: id })); novos = []; atualizar();
  }) : null;
  const tela = h('dialog', { className: 'talentos', 'aria-label': 'Árvore de talentos' },
    h('h2', {}, 'ÁRVORE DE TALENTOS'),
    h('div', { className: 'tal-barra' }, pontos, confirmar, desfazer, som, zerar, botao('Fechar', () => tela.close())),
    msg, arvores);
  const el = h('section', { className: 'tal-aba' }, h('h2', {}, 'Talentos'), resumo, caminhos, botao('Abrir árvore de talentos', () => tela.showModal()), tela);

  function usar(t) {
    const m = qtd(t) === t.maximo ? 'já está completo' : trava(t) || (livres() < 1 ? 'sem pontos livres' : '');
    if (!m) novos.push(t.id);
    msg.textContent = `${t.nome} (${efeito(t.efeito)})${m ? `: ${m}.` : `: ${qtd(t)}/${t.maximo}. Falta confirmar.`}`;
    bip(m ? [110] : [523, 784]);
    desenhar(t.id, !m);
  }
  function desenhar(foco, festa) {
    const l = livres();
    pontos.textContent = `Pontos livres: ${l}`;
    resumo.textContent = `${l} ponto(s) de talento para gastar. Você ganha 1 por nível.`;
    arvores.replaceChildren(...['forca', 'muralha', 'bando', p.classe_id].map((a) => {
      const nos = meus().filter((t) => t.arvore === a).sort((x, y) => x.pos - y.pos);
      if (!nos.length) return '';
      const c = COR[a] || '#3db8ff';
      const svg = s('svg', { viewBox: '0 70 200 520' });
      for (const t of nos) {
        const [x, y, r] = P[t.pos], v = qtd(t), tr = trava(t);
        for (const i of t.pais) {
          const aceso = v || (!tr && qtd(nos[i]) === nos[i].maximo);
          svg.append(s('path', { d: `M${P[i][0]} ${P[i][1]}V${y+r+28}H${x}V${y}`, fill: 'none', stroke: aceso ? c : '#39406b', 'stroke-width': 5 }));
        }
      }
      for (const t of nos) {
        const [x, y, r] = P[t.pos], v = qtd(t), tr = trava(t), cheio = v === t.maximo, tam = r > 20 ? 3 : 2.5;
        const cor = cheio ? '#0b1026' : v || !tr ? '#fff4d6' : '#8c91b5';
        const g = s('g', { tabindex: 0, role: 'button', 'data-id': t.id, 'aria-label': `${t.nome}, ${v} de ${t.maximo}`,
          class: cheio ? 'max' : !tr && l > 0 ? 'pode' : '', opacity: tr && !v ? 0.55 : 1 });
        g.append(s('title', {}, `${t.nome}: ${efeito(t.efeito)}${tr ? ` (${tr})` : ''}`),
          s('path', { d: quad(x, y, r + 3), fill: '#000' }),
          s('path', { class: 'cx', d: quad(x, y, r), fill: cheio ? c : v ? '#2d376b' : '#0b1026', stroke: v || !tr ? c : '#6b7199', 'stroke-width': 3 }));
        ICO[Object.keys(t.efeito)[0]].split('/').forEach((linha, b) => [...linha].forEach((px, a2) => {
          if (px === '#') g.append(s('rect', { x: x + (a2 - 4.5) * tam, y: y + (b - 4.5) * tam, width: tam, height: tam, fill: cor }));
        }));
        g.append(s('rect', { x: x - 19, y: y + r + 4, width: 38, height: 16, fill: '#000' }),
          s('text', { x, y: y + r + 17, 'text-anchor': 'middle', 'font-size': 13, fill: cheio ? c : '#fff4d6' }, `${v}/${t.maximo}`));
        g.addEventListener('click', () => usar(t));
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); usar(t); } });
        svg.append(g);
        if (festa && t.id === foco) {
          for (let i = 0; i < 12; i++) {
            const f = s('rect', { x: x - 3, y: y - 3, width: 6, height: 6, fill: i % 2 ? '#fff4d6' : c, class: 'part' });
            f.style.setProperty('--x', `${Math.cos(i * 0.52) * 48}px`); f.style.setProperty('--y', `${Math.sin(i * 0.52) * 48}px`);
            svg.append(f); setTimeout(() => f.remove(), 650);
          }
        }
      }
      return h('div', { className: `tal-col c-${COR[a] ? a : 'classe'}` },
        h('h3', {}, nos[0].caminho, h('small', {}, `Pontos: ${nos.reduce((n, t) => n + qtd(t), 0)}`)), svg);
    }));
    caminhos.replaceChildren(...['forca', 'muralha', 'bando', p.classe_id].map((a) => {
      const nos = meus().filter((t) => t.arvore === a);
      return nos.length ? h('div', {}, h('span', {}, nos[0].caminho), h('b', {}, `${nos.reduce((n, t) => n + (feitos[t.id] || 0), 0)} pt`)) : '';
    }));
    if (foco) arvores.querySelector(`[data-id="${foco}"]`)?.focus({ preventScroll: true });
  }

  return {
    el,
    livres: () => (p?.sistema === 'd10' && lista.length ? Math.max(0, livres()) : 0),
    abrir: () => tela.showModal(),
    async renderizar(personagem) {
      p = personagem;
      try {
        if (!lista.length) lista = await exec(db.from('talentos').select('*'));
        const meusPontos = await exec(db.from('talentos_personagem').select('*').eq('personagem_id', id));
        feitos = Object.fromEntries(meusPontos.map((x) => [x.talento_id, x.pontos]));
      } catch {
        resumo.textContent = 'Talentos indisponíveis: rode a migração 027 no Supabase.';
        return;
      }
      // os balões "De onde vem" usam esta lista
      p.talentos = lista.filter((t) => feitos[t.id]).map((t) => ({ nome: t.nome, efeito: t.efeito, pontos: feitos[t.id] }));
      if (p.sistema !== 'd10') { resumo.textContent = 'Disponível depois de montar o personagem.'; return; }
      const nova = JSON.stringify([feitos, p.nivel, p.classe_id]);
      if (nova !== assinatura) { assinatura = nova; novos = []; desenhar(); }
    },
  };
}
