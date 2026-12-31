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

// Corta a sobra transparente: assim a altura na tela é a do desenho, não a do arquivo.
const recortes = new Map();
export function recortar(src) {
  if (!recortes.has(src)) recortes.set(src, (async () => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const e = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * e)), alt = Math.max(1, Math.round(img.naturalHeight * e));
    const c = h('canvas', { width: w, height: alt }), g = c.getContext('2d');
    g.drawImage(img, 0, 0, w, alt);
    const p = g.getImageData(0, 0, w, alt).data;
    let x0 = w, y0 = alt, x1 = -1, y1 = -1;
    for (let y = 0; y < alt; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > 40) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
    if (x1 < 0) return src;
    const s = h('canvas', { width: x1 - x0 + 1, height: y1 - y0 + 1 });
    s.getContext('2d').drawImage(c, x0, y0, s.width, s.height, 0, 0, s.width, s.height);
    return s.toDataURL('image/png');
  })().catch(() => { recortes.delete(src); return src; }));
  return recortes.get(src);
}

/** Mostra o sprite recortado, sem piscar quando nada mudou. */
export function pintarSprite(img, src) {
  if (img.dataset.origem === src) return;
  img.dataset.origem = src;
  recortar(src).then((url) => { if (img.dataset.origem === src) img.src = url; });
}
