// Cena ilustrativa: todos veem; o mestre edita tudo; o jogador, só o próprio personagem.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { painelMesa } from './mesa.js';

const FUNDOS = [['fundo-canal', 'Cidade do canal'], ['fundo-cerejeiras', 'Vila das cerejeiras'], ['fundo-praca', 'Praça da fonte']];
const PRONTOS = [['jog-lutador', 'Lutador'], ['jog-espadachim', 'Espadachim'], ['jog-mascarado', 'Mascarado']];
const ALTURA = 30; // altura de um personagem novo, em % do cenário

// Apaga fundo liso ligado às bordas e reduz mantendo a transparência.
async function preparar(arquivo) {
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

export function painelCena(perfil) {
  const ehMestre = perfil.papel === 'mestre';
  const meu = (p) => p.dono_id === perfil.id;
  let minha = null;
  const palco = h('div', { className: 'cena' });
  const situacao = h('p', { className: 'estado erro', role: 'status' });
  const pecas = new Map();
  let selecionada = null, arrastando = null;
  const tabela = () => db.from('cena_pecas');
  const mesa = painelMesa(palco, pecas);
  let gente = [];
  // O mestre diz qual participante é o boneco selecionado.
  const quem = ehMestre ? h('select', { disabled: true }) : null;
  if (quem) quem.onchange = async () => {
    try { await exec(tabela().update({ quem: quem.value || null }).eq('id', selecionada)); situacao.textContent = ''; }
    catch (e) { situacao.textContent = 'Ligação não salva: ' + e.message; }
    atualizar();
  };
  const listarQuem = () => {
    if (!quem || document.activeElement === quem) return;
    const atual = pecas.get(selecionada)?.peca?.quem ?? '';
    quem.replaceChildren(h('option', { value: '' }, 'Pelo nome do boneco'), ...gente.map((p) => h('option', { value: p.nome }, p.nome)));
    quem.value = atual; quem.disabled = !selecionada;
  };
  const posicionar = (img, p) => Object.assign(img.style, { left: p.x + '%', top: (p.y - p.h) + '%', height: p.h + '%' });

  function selecionar(id) {
    selecionada = id;
    pecas.forEach((img, k) => img.classList.toggle('sel', k === id));
    if (ehMestre) { remover.disabled = !id; listarQuem(); }
  }

  function criar(p, dados) {
    const img = h('img', { src: dados, alt: p.nome, title: p.nome, draggable: false });
    // Só os sprites antigos, em pixel art, ficam sem suavização.
    if (/^img\/cena\/(?!jog-)/.test(dados)) img.classList.add('pixel');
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

  const fundo = ehMestre ? h('select', {}, FUNDOS.map(([v, t]) => h('option', { value: v }, t))) : null;
  if (fundo) fundo.onchange = async () => {
    try { await exec(db.from('cena_config').update({ fundo: fundo.value }).eq('id', 1)); situacao.textContent = ''; }
    catch (e) { situacao.textContent = 'Cenário não salvo: ' + e.message; }
    atualizar();
  };

  async function renderizar() {
    try {
      const config = await exec(db.from('cena_config').select('fundo').eq('id', 1).maybeSingle());
      const escolhido = config?.fundo ?? 'fundo-praca';
      palco.style.backgroundImage = `url(img/cena/${escolhido}.webp)`;
      // Endereço completo: o CSS resolveria um caminho relativo a partir da pasta css/.
      document.documentElement.style.setProperty('--fundo-cena', `url("${new URL(`img/cena/${escolhido}.webp`, document.baseURI)}")`);
      if (fundo && document.activeElement !== fundo) fundo.value = escolhido;
      const lista = await exec(tabela().select('id,nome,lado,x,y,h,dono_id,quem'));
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
      mesa.nomes();
      // Liga sozinho o boneco do jogador ao nome da ficha dele.
      if (!ehMestre && minha && !minha.quem) {
        const f = await exec(db.from('personagens').select('nome').eq('dono_id', perfil.id).limit(1));
        if (f[0]) await exec(tabela().update({ quem: f[0].nome }).eq('id', minha.id));
      }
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
            x: (lado === 'jogador' ? 8 : 60) + (k % 4) * 8, y: 68 + (k % 4) * 6 + (k > 3 ? 8 : 0), h: ALTURA }));
        }
      } catch (e) { alert('Imagem não salva: ' + e.message); }
      entrada.value = ''; atualizar();
    };
    return h('label', { className: 'campo' }, h('span', {}, rotulo), entrada);
  }

  // Jogador: um só personagem. Trocar a imagem mantém a posição.
  async function trocarMeu(nome, dados) {
    const nova = { nome, lado: 'jogador', dados, dono_id: perfil.id, x: minha?.x ?? 8, y: minha?.y ?? 80, h: minha?.h ?? ALTURA, quem: minha?.quem ?? null };
    await exec(tabela().delete().eq('dono_id', perfil.id));
    await exec(tabela().insert(nova));
  }

  function meuArquivo() {
    const entrada = h('input', { type: 'file', accept: 'image/*' });
    entrada.onchange = async () => {
      const arquivo = entrada.files[0];
      if (!arquivo) return;
      entrada.disabled = true;
      try { await trocarMeu(arquivo.name.slice(0, 120), await preparar(arquivo)); }
      catch (e) { alert('Imagem não salva: ' + e.message); }
      entrada.value = ''; entrada.disabled = false; atualizar();
    };
    return h('label', { className: 'campo' }, h('span', {}, 'Ou importe o seu (PNG)'), entrada);
  }

  // Personagens prontos: o jogador troca o seu; o mestre coloca mais um na cena.
  const galeria = h('div', { className: 'galeria' }, h('span', {}, ehMestre ? 'Colocar jogador pronto' : 'Escolha o seu personagem'),
    PRONTOS.map(([arq, nome]) => {
      const b = h('button', { type: 'button' }, h('img', { src: `img/cena/${arq}.webp`, alt: '' }), nome);
      b.onclick = async () => {
        b.disabled = true;
        try {
          const dados = `img/cena/${arq}.webp`;
          if (ehMestre) {
            const k = [...pecas.values()].filter((i) => i.peca?.lado === 'jogador').length % 8;
            await exec(tabela().insert({ nome, lado: 'jogador', dados, x: 6 + (k % 4) * 9, y: 72 + (k % 4) * 6 + (k > 3 ? 6 : 0), h: ALTURA }));
          } else await trocarMeu(nome, dados);
        } catch (e) { alert('Personagem não colocado: ' + e.message); }
        b.disabled = false; atualizar();
      };
      return b;
    }));

  const remover = ehMestre ? botao('Remover selecionado', async () => {
    await exec(tabela().delete().eq('id', selecionada)); selecionar(null); atualizar();
  }, { disabled: true }) : botao('Remover meu personagem', async () => {
    await exec(tabela().delete().eq('dono_id', perfil.id)); atualizar();
  }, { disabled: true });
  const controles = ehMestre ? h('div', { className: 'linha' },
    h('label', { className: 'campo' }, h('span', {}, 'Cenário'), fundo),
    importar('jogador', 'Importar jogador'), importar('inimigo', 'Importar inimigo'),
    h('label', { className: 'campo' }, h('span', {}, 'Este boneco é'), quem), remover,
    botao('Limpar cena', async () => {
      if (!confirm('Remover todos os personagens da cena?')) return;
      await exec(tabela().delete().not('id', 'is', null)); atualizar();
    }, { className: 'perigo' })) : h('div', { className: 'linha' }, meuArquivo(), remover);

  const combate = (atual, participantes = [], eventos = []) => {
    gente = participantes; listarQuem();
    mesa.renderizar(atual, participantes, eventos);
  };
  return { el: h('section', {}, palco, mesa.times, mesa.hist, galeria, controles, situacao), renderizar, combate };
}
