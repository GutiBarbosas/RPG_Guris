// Cena ilustrativa: todos veem; o mestre edita tudo; o jogador, só o próprio personagem.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

// Apaga fundo liso ligado às bordas e reduz mantendo a transparência.
async function preparar(arquivo) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(arquivo.type)) throw new Error('Use PNG, JPG, WEBP ou GIF.');
  const bmp = await createImageBitmap(arquivo);
  for (const lado of [512, 384, 256]) {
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

export function painelCena(perfil) {
  const ehMestre = perfil.papel === 'mestre';
  const meu = (p) => p.dono_id === perfil.id;
  let minha = null;
  const palco = h('div', { className: 'cena' });
  const situacao = h('p', { className: 'estado erro', role: 'status' });
  const pecas = new Map();
  let selecionada = null, arrastando = null;
  const tabela = () => db.from('cena_pecas');
  const posicionar = (img, p) => Object.assign(img.style, { left: p.x + '%', top: (p.y - p.h) + '%', height: p.h + '%' });

  function selecionar(id) {
    selecionada = id;
    pecas.forEach((img, k) => img.classList.toggle('sel', k === id));
    if (ehMestre) remover.disabled = !id;
  }

  function criar(p, dados) {
    const img = h('img', { src: dados, alt: p.nome, title: p.nome, draggable: false });
    if (ehMestre || meu(p)) img.onpointerdown = (ev) => {
      ev.preventDefault(); selecionar(p.id); arrastando = p.id;
      img.setPointerCapture(ev.pointerId);
      let px = ev.clientX, py = ev.clientY, { x, y } = img.peca, moveu = false;
      img.onpointermove = (m) => {
        const r = palco.getBoundingClientRect();
        x += (m.clientX - px) / r.width * 100; y += (m.clientY - py) / r.height * 100;
        px = m.clientX; py = m.clientY; moveu = true;
        posicionar(img, { ...img.peca, x, y });
      };
      img.onpointerup = img.onpointercancel = async () => {
        img.onpointermove = img.onpointerup = img.onpointercancel = null;
        try {
          if (moveu) { await exec(tabela().update({ x, y }).eq('id', p.id)); Object.assign(img.peca, { x, y }); }
          situacao.textContent = '';
        } catch (e) { situacao.textContent = 'Posição não salva: ' + e.message; }
        arrastando = null; atualizar();
      };
    };
    return img;
  }

  async function renderizar() {
    try {
      const lista = await exec(tabela().select('id,nome,lado,x,y,h,dono_id'));
      const novas = lista.filter((p) => !pecas.has(p.id)).map((p) => p.id);
      const dados = novas.length ? await exec(tabela().select('id,dados').in('id', novas)) : [];
      for (const d of dados) {
        const img = criar(lista.find((p) => p.id === d.id), d.dados);
        pecas.set(d.id, img); palco.append(img);
        if (!ehMestre && meu(img.peca = lista.find((p) => p.id === d.id))) img.style.zIndex = 1;
      }
      for (const p of lista) {
        const img = pecas.get(p.id);
        if (img && arrastando !== p.id) { img.peca = p; posicionar(img, p); }
      }
      for (const [id, img] of pecas) if (!lista.some((p) => p.id === id)) {
        img.remove(); pecas.delete(id);
        if (selecionada === id) selecionar(null);
      }
      minha = lista.find(meu) || null;
      if (!ehMestre) remover.disabled = !minha;
      situacao.textContent = '';
    } catch (e) { situacao.textContent = 'Cena indisponível: ' + e.message; }
  }

  function importar(lado, rotulo) {
    const entrada = h('input', { type: 'file', accept: 'image/*', multiple: true });
    entrada.onchange = async () => {
      try {
        let n = [...pecas.values()].filter((i) => i.peca?.lado === lado).length;
        for (const arquivo of entrada.files) {
          const k = n++ % 8;
          await exec(tabela().insert({ nome: arquivo.name.slice(0, 120), lado, dados: await preparar(arquivo),
            x: (lado === 'jogador' ? 8 : 60) + (k % 4) * 8, y: 62 + (k % 4) * 6 + (k > 3 ? 12 : 0), h: 24 }));
        }
      } catch (e) { alert('Imagem não salva: ' + e.message); }
      entrada.value = ''; atualizar();
    };
    return h('label', { className: 'campo' }, h('span', {}, rotulo), entrada);
  }

  // Jogador: um só personagem. Trocar a imagem mantém a posição.
  function meuArquivo() {
    const entrada = h('input', { type: 'file', accept: 'image/*' });
    entrada.onchange = async () => {
      const arquivo = entrada.files[0];
      if (!arquivo) return;
      entrada.disabled = true;
      try {
        const nova = { nome: arquivo.name.slice(0, 120), lado: 'jogador', dados: await preparar(arquivo),
          dono_id: perfil.id, x: minha?.x ?? 8, y: minha?.y ?? 70, h: minha?.h ?? 24 };
        await exec(tabela().delete().eq('dono_id', perfil.id));
        await exec(tabela().insert(nova));
      } catch (e) { alert('Imagem não salva: ' + e.message); }
      entrada.value = ''; entrada.disabled = false; atualizar();
    };
    return h('label', { className: 'campo' }, h('span', {}, 'Meu personagem (PNG)'), entrada);
  }

  const remover = ehMestre ? botao('Remover selecionado', async () => {
    await exec(tabela().delete().eq('id', selecionada)); selecionar(null); atualizar();
  }, { disabled: true }) : botao('Remover meu personagem', async () => {
    await exec(tabela().delete().eq('dono_id', perfil.id)); atualizar();
  }, { disabled: true });
  const controles = ehMestre ? h('div', { className: 'linha' },
    importar('jogador', 'Importar jogador'), importar('inimigo', 'Importar inimigo'), remover,
    botao('Limpar cena', async () => {
      if (!confirm('Remover todos os personagens da cena?')) return;
      await exec(tabela().delete().not('id', 'is', null)); atualizar();
    }, { className: 'perigo' })) : h('div', { className: 'linha' }, meuArquivo(), remover);

  return { el: h('section', {}, palco, controles, situacao), renderizar };
}
