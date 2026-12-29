// Imagens ficam na tabela "imagens" (reduzidas no navegador), protegidas por RLS.
import { db, exec } from './supabase.js';
import { h } from './dom.js';

const cache = new Map();

export function miniatura(classe = 'retrato') {
  const img = h('img', { className: classe, alt: '', hidden: true });
  let atual = null;
  return {
    el: img,
    async mostrar(id) {
      if (id === atual) return;
      atual = id;
      img.hidden = true;
      if (!id) return;
      try {
        if (!cache.has(id)) {
          const r = await exec(db.from('imagens').select('dados').eq('id', id).maybeSingle());
          if (r) cache.set(id, r.dados);
        }
        if (atual === id && cache.has(id)) { img.src = cache.get(id); img.hidden = false; }
        else if (atual === id) atual = null;
      } catch { atual = null; }
    },
  };
}

async function reduzir(arquivo) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(arquivo.type)) throw new Error('Use uma imagem PNG, JPG, WEBP ou GIF.');
  const bmp = await createImageBitmap(arquivo).catch(() => { throw new Error('Arquivo de imagem inválido ou corrompido.'); });
  for (const [lado, q] of [[512, 0.85], [512, 0.65], [320, 0.6]]) {
    const e = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const c = h('canvas', { width: Math.max(1, Math.round(bmp.width * e)), height: Math.max(1, Math.round(bmp.height * e)) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let url = c.toDataURL('image/webp', q);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', q);
    if (url.length <= 400000) return url;
  }
  throw new Error('A imagem é grande demais.');
}

export async function enviarImagem(arquivo) {
  const dados = await reduzir(arquivo);
  const r = await exec(db.from('imagens').insert({ dados }).select('id').single());
  return r.id;
}

/** Seletor de arquivo que envia a imagem e grava o id no registro dono. */
export function seletorImagem(aoEnviar) {
  const entrada = h('input', { type: 'file', accept: 'image/*' });
  entrada.addEventListener('change', async () => {
    const arquivo = entrada.files[0];
    if (!arquivo) return;
    entrada.disabled = true;
    try { await aoEnviar(await enviarImagem(arquivo)); }
    catch (e) { alert('Imagem não salva: ' + e.message); }
    finally { entrada.value = ''; entrada.disabled = false; }
  });
  return h('label', { className: 'campo' }, h('span', {}, 'Imagem'), entrada);
}
