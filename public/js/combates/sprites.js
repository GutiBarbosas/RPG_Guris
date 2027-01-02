// Sprites da batalha: os prontos, a importação e o recorte que deixa todos do mesmo tamanho.
import { h } from '../core/dom.js';
import { EXTRAS } from './sprites-extras.js';

export const PRONTOS = [['img/cena/jog-lutador.webp', 'Lutador'], ['img/cena/jog-espadachim.webp', 'Espadachim'],
  ['img/cena/jog-mascarado.webp', 'Mascarado'], ['img/cena/capitao.webp', 'Capitão'], ['img/cena/p2.webp', 'Pirata'], ...EXTRAS];
const POR_NOME = new Map(EXTRAS.map(([src, nome]) => [simples(nome), src]));

/** Texto sem acentos e em minúsculas, para comparar nomes e buscar. */
export function simples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
/** Desenho que tem o mesmo nome do participante, se houver. */
export const spriteDoNome = (nome) => POR_NOME.get(simples(nome));
// Para onde cada desenho pronto olha no arquivo original. Quem está de frente fica fora.
const OLHA_DIREITA = new Set(['jog-lutador', 'mascarado-alado', 'pirata-atirador', 'marinheiro-recruta', 'guerreiro-skypiea',
  'homem-peixe-arlong', 'guarda-drum', 'atirador-skypiea', 'soldado-enies-lobby']);
const OLHA_ESQUERDA = new Set(['don-krieg', 'arlong', 'capitao-marinha', 'vice-almirante', 'atirador-water-7',
  'agente-baroque', 'p2', 'pirata-comum']);
// Marca gravada junto do desenho quando alguém toca em "Virar". O navegador ignora o trecho depois do #.
const VIRAR = '#virar';
const semMarca = (src) => src.replace(VIRAR, '');
export const virarSprite = (src) => (src.endsWith(VIRAR) ? semMarca(src) : src + VIRAR);

/** Personagens olham para a direita e inimigos para a esquerda; "Virar" inverte o resultado. */
export function espelhado(src, lado) {
  const nome = semMarca(src).match(/img\/cena\/(.+)\.webp$/)?.[1];
  const automatico = lado === 'jogador' ? OLHA_ESQUERDA.has(nome) : lado === 'inimigo' && OLHA_DIREITA.has(nome);
  return automatico !== src.endsWith(VIRAR);
}

export const PADRAO = { jogador: 'img/cena/jog-espadachim.webp', inimigo: 'img/cena/p2.webp' };

// Apaga fundo liso ligado às bordas e reduz mantendo a transparência.
export async function preparar(arquivo) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(arquivo.type)) throw new Error('Use PNG, JPG, WEBP ou GIF.');
  const bmp = await createImageBitmap(arquivo);
  for (const lado of [1024, 768, 512, 384, 256]) {
    const e = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * e)), alt = Math.max(1, Math.round(bmp.height * e));
    const c = h('canvas', { width: w, height: alt }), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0, w, alt);
    const d = g.getImageData(0, 0, w, alt), p = d.data, r = p.slice(0, 4);
    if (r[3] >= 250) {
      const fila = [];
      for (let x = 0; x < w; x++) fila.push(x, (alt - 1) * w + x);
      for (let y = 0; y < alt; y++) fila.push(y * w, y * w + w - 1);
      while (fila.length) {
        const i = fila.pop(), o = i * 4, x = i % w;
        if (!p[o + 3] || Math.abs(p[o] - r[0]) + Math.abs(p[o + 1] - r[1]) + Math.abs(p[o + 2] - r[2]) > 60) continue;
        p[o + 3] = 0;
        if (x) fila.push(i - 1);
        if (x < w - 1) fila.push(i + 1);
        if (i >= w) fila.push(i - w);
        if (i < w * (alt - 1)) fila.push(i + w);
      }
      g.putImageData(d, 0, 0);
    }
    let url = c.toDataURL('image/webp', 0.9);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
    if (url.length <= 400000) return url;
  }
  throw new Error('A imagem é grande demais.');
}

// Corta a sobra transparente e leva todos os desenhos para a mesma grade de pixel,
// com contorno escuro: prontos e importados ficam no mesmo estilo e tamanho.
const ALTURA_PIXEL = 480; // resolução alta: sem serrilhado ao ampliar
const TRACO = 3; // espessura do contorno nessa resolução
const recortes = new Map();
function tela(w, alt) {
  const c = h('canvas', { width: w, height: alt });
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
function caixaDe(p, w, alt) {
  let x0 = w, y0 = alt, x1 = -1, y1 = -1;
  for (let y = 0; y < alt; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > 40) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
// Desenhos pequenos vindos de folha de recortes têm borda branca e um piso claro: apaga os dois.
function limpar(g, w, alt) {
  const d = g.getImageData(0, 0, w, alt), p = d.data;
  for (let passada = 0; passada < 3; passada++) {
  const original = p.slice();
  const vazio = (x, y) => x < 0 || y < 0 || x >= w || y >= alt || original[(y * w + x) * 4 + 3] <= 40;
  for (let y = 0; y < alt; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    const max = Math.max(p[o], p[o + 1], p[o + 2]), min = Math.min(p[o], p[o + 1], p[o + 2]);
    const piso = y > alt * 0.88 && max > 105 && max - min < 48;
    const borda = min > 165 && (vazio(x - 1, y) || vazio(x + 1, y) || vazio(x, y - 1) || vazio(x, y + 1));
    if (piso || borda) p[o + 3] = 0;
  }
  }
  g.putImageData(d, 0, 0);
}
export function recortar(src) {
  if (!recortes.has(src)) recortes.set(src, (async () => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const e = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * e)), alt = Math.max(1, Math.round(img.naturalHeight * e));
    const [c, g] = tela(w, alt);
    g.drawImage(img, 0, 0, w, alt);
    if (!src.startsWith('data:') && img.naturalHeight <= 300) limpar(g, w, alt);
    const caixa = caixaDe(g.getImageData(0, 0, w, alt).data, w, alt);
    if (!caixa) return src;
    const [x0, y0, cw, ch] = caixa;
    const larg = Math.max(1, Math.round(cw * ALTURA_PIXEL / ch));
    const [m, gm] = tela(larg, ALTURA_PIXEL);
    gm.imageSmoothingQuality = 'high';
    gm.drawImage(c, x0, y0, cw, ch, 0, 0, larg, ALTURA_PIXEL);
    const d = gm.getImageData(0, 0, larg, ALTURA_PIXEL), p = d.data;
    for (let i = 3; i < p.length; i += 4) if (p[i] < 24) p[i] = 0; // mantém a borda suave
    gm.putImageData(d, 0, 0);
    // Contorno: a silhueta escurecida, deslocada um ponto para cada lado, por baixo do desenho.
    const [sombra, gs] = tela(larg, ALTURA_PIXEL);
    gs.drawImage(m, 0, 0);
    gs.globalCompositeOperation = 'source-in';
    gs.fillStyle = '#1c1216';
    gs.fillRect(0, 0, larg, ALTURA_PIXEL);
    const [s, fim] = tela(larg + 2 * TRACO, ALTURA_PIXEL + 2 * TRACO);
    for (const dx of [0, TRACO, 2 * TRACO]) for (const dy of [0, TRACO, 2 * TRACO]) if (dx !== TRACO || dy !== TRACO) fim.drawImage(sombra, dx, dy);
    fim.drawImage(m, TRACO, TRACO);
    return s.toDataURL('image/png');
  })().catch(() => { recortes.delete(src); return src; }));
  return recortes.get(src);
}

/** Mostra o sprite recortado e virado para o lado certo, sem piscar quando nada mudou. */
export function pintarSprite(img, src, lado) {
  img.style.transform = espelhado(src, lado) ? 'scaleX(-1)' : '';
  const origem = semMarca(src);
  if (img.dataset.origem === origem) return;
  img.dataset.origem = origem;
  recortar(origem).then((url) => { if (img.dataset.origem === origem) img.src = url; });
}
