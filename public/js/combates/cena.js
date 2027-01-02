// A tela única da batalha: cenário, lutadores em posições fixas, histórico, menu e reação.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { animador } from './animar.js';
import { painelMesa } from './mesa.js';
import { painelTurno } from './acoes.js';
import { classeEvento } from './log.js';
import { PRONTOS, PADRAO, preparar, pintarSprite, virarSprite, simples, spriteDoNome } from './sprites.js';

export const FUNDOS = [['fundo', 'Porto pirata'], ['fundo-praca', 'Praça da fonte'], ['fundo-canal', 'Cidade do canal'], ['fundo-cerejeiras', 'Vila das cerejeiras']];
export const LIMITE = { jogador: 5, inimigo: 6 };
// Posição dos pés: x e y em % da tela, em diagonal e de frente um para o outro.
const VAGAS = {
  jogador: [[41.3, 71], [30.8, 61.4], [21.2, 49.1], [12, 57.9], [36.5, 45.7], [28, 74]],
  inimigo: [[64.3, 52.3], [76.3, 60.4], [87, 72], [55.9, 63.8], [84.9, 47.8], [70, 73.8], [50, 49], [94.5, 57]],
};
const ladoDe = (p) => (p.tipo === 'personagem' ? 'jogador' : 'inimigo');
const semNumero = (nome) => nome.replace(/ \d+$/, '');

export function painelCena(perfil) {
  const ehMestre = perfil.papel === 'mestre';
  const tabela = () => db.from('cena_pecas');
  const situacao = h('p', { className: 'estado erro', role: 'status' });

  // ----- sprites guardados -----
  let pecas = [];
  const dadosDe = new Map();
  async function carregar() {
    const lista = await exec(tabela().select('id,nome,lado,dono_id,quem'));
    const novas = lista.filter((p) => !dadosDe.has(p.id)).map((p) => p.id);
    if (novas.length) for (const d of await exec(tabela().select('id,dados').in('id', novas))) dadosDe.set(d.id, d.dados);
    pecas = lista.map((p) => ({ ...p, dados: dadosDe.get(p.id) }));
  }
  // O boneco que o jogador escolheu vale mais que um colocado sem dono.
  const pecaDe = (nome) => pecas.find((x) => x.quem === nome && x.dono_id) ?? pecas.find((x) => x.quem === nome)
    ?? pecas.find((x) => !x.quem && x.nome === nome);
  const spriteDe = (nome, lado) => (pecaDe(nome) ?? pecaDe(semNumero(nome)))?.dados
    ?? spriteDoNome(nome) ?? spriteDoNome(semNumero(nome)) ?? PADRAO[lado];

  // Grava qual sprite representa o participante. A linha antiga sai e entra outra.
  async function definirSprite(nome, lado, dados) {
    await carregar();
    const antigas = pecas.filter((x) => x.quem === nome);
    const dono = antigas.find((x) => x.dono_id)?.dono_id ?? null;
    if (antigas.length) await exec(tabela().delete().in('id', antigas.map((x) => x.id)));
    await exec(tabela().insert({ nome: nome.slice(0, 120), quem: nome.slice(0, 120), lado: dono ? 'jogador' : lado, dono_id: dono, dados, x: 0, y: 50, h: 30 }));
  }

  // ----- janela de escolha -----
  const janela = h('dialog', { className: 'escolha janela-ff' });
  function escolherSprite(lado) {
    return new Promise((pronto) => {
      let escolhido = null;
      const vistos = new Set(PRONTOS.map(([src]) => src));
      const opcoes = [...PRONTOS];
      for (const p of pecas) if (p.dados?.startsWith('data:') && !vistos.has(p.dados)) { vistos.add(p.dados); opcoes.push([p.dados, p.nome]); }
      const fechar = (v) => { escolhido = v; janela.close(); };
      const entrada = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Importar sprite (PNG)' });
      entrada.onchange = async () => {
        const arquivo = entrada.files[0];
        if (!arquivo) return;
        try {
          const dados = await preparar(arquivo);
          // O do mestre fica na coleção; o do jogador passa a ser o boneco dele.
          if (ehMestre) await exec(tabela().insert({ nome: arquivo.name.slice(0, 120), lado, dados, x: 0, y: 50, h: 30 }));
          fechar(dados);
        } catch (e) { alert('Imagem não salva: ' + e.message); entrada.value = ''; }
      };
      const busca = h('input', { type: 'search', placeholder: 'Buscar pelo nome', 'aria-label': 'Buscar sprite' });
      busca.oninput = () => {
        for (const b of janela.querySelectorAll('.galeria-sprites button')) b.hidden = !simples(b.title).includes(simples(busca.value));
      };
      janela.replaceChildren(h('h3', {}, 'Escolha o sprite'), busca,
        h('div', { className: 'galeria-sprites' }, opcoes.map(([src, nome]) => {
          const img = h('img', { alt: '' });
          pintarSprite(img, src, lado);
          return h('button', { type: 'button', title: nome, onclick: () => fechar(src) }, img, h('span', {}, nome));
        })),
        h('label', { className: 'campo' }, h('span', {}, 'Ou importe (PNG)'), entrada),
        h('button', { type: 'button', onclick: () => fechar(null) }, 'Fechar'));
      janela.addEventListener('close', () => pronto(escolhido), { once: true });
      janela.showModal();
    });
  }

  // ----- tela -----
  const palco = h('div', { className: 'arena' });
  const lutadores = new Map();
  const cartas = new Map();
  let marcado = null, combate = null, gente = [], eventos = [];
  const mesa = painelMesa(palco, (id) => lutadores.get(id)?.el);
  const rodada = h('div', { className: 'janela-ff rodada' });
  const ficha = h('div', { className: 'janela-ff da-vez-ficha' });
  const ordem = h('div', { className: 'janela-ff ordem' });
  const grupo = h('div', { className: 'grupo-cartas' });
  const hist = h('ul', { className: 'janela-ff hist', hidden: true });
  const ultimo = h('button', { type: 'button', className: 'janela-ff ultimo', title: 'Ver o histórico', onclick: () => { hist.hidden = !hist.hidden; } });
  const fora = h('div', { className: 'fora' });
  const turno = painelTurno(ehMestre, () => marcado, mirar);

  // Seta sobre quem vai receber o golpe.
  function mirar(id) { lutadores.forEach((l, k) => l.el.classList.toggle('alvo', k === id)); }

  function marcar(id) {
    marcado = id;
    lutadores.forEach((l, k) => l.el.classList.toggle('marcado', k === id));
    cartas.forEach((c, k) => c.el.classList.toggle('marcado', k === id));
    darVez.disabled = trocar.disabled = !id;
    virar.disabled = ehMestre && !id;
    turno.mirar();
  }

  const rpc = async (nome, args) => { await exec(db.rpc(nome, args)); atualizar(); };
  const iniciativa = botao('Rolar iniciativa (D10)', () => rpc('rolar_iniciativa', { p_combate: combate.id }));
  const darVez = botao('Dar a vez ao marcado', () => rpc('escolher_vez', { p_combate: combate.id, p_ator: marcado }), { disabled: true });
  const trocar = botao('Trocar sprite do marcado', async () => {
    const p = gente.find((x) => x.id === marcado);
    if (!p) return;
    const dados = await escolherSprite(ladoDe(p));
    if (dados) await definirSprite(p.nome, ladoDe(p), dados);
    atualizar();
  }, { disabled: true });
  const desfazer = botao('↩ Desfazer última jogada', async () => {
    if (!confirm('Desfazer a última jogada? Vida, vigor, itens e turno voltam ao que eram.')) return;
    await rpc('desfazer_jogada', { p_combate: combate.id });
  });
  // O mestre vira qualquer lutador marcado; o jogador, só o próprio boneco.
  const virar = botao(ehMestre ? '↔ Virar o marcado' : '↔ Virar meu boneco', async () => {
    if (ehMestre) {
      const p = gente.find((x) => x.id === marcado);
      if (!p) return;
      await definirSprite(p.nome, ladoDe(p), virarSprite(spriteDe(p.nome, ladoDe(p))));
    } else {
      await trocarMeuBoneco((nome, atual) => virarSprite(atual ?? spriteDe(nome, 'jogador')));
    }
    await carregar();
    if (combate) desenhar();
    atualizar();
  }, { disabled: ehMestre });

  // Jogador: um só boneco, sempre numa linha nova (os outros só releem linhas novas).
  async function trocarMeuBoneco(escolher) {
    const f = (await exec(db.from('personagens').select('nome').eq('dono_id', perfil.id).limit(1)))[0];
    const nome = f?.nome ?? perfil.nome;
    await carregar();
    const dados = await escolher(nome, pecas.find((p) => p.dono_id === perfil.id)?.dados);
    if (!dados) return;
    await exec(tabela().delete().eq('dono_id', perfil.id));
    await exec(tabela().insert({ nome: nome.slice(0, 120), quem: f?.nome ?? null, lado: 'jogador', dono_id: perfil.id, dados, x: 0, y: 50, h: 30 }));
    atualizar();
  }
  const meuBoneco = botao('Meu personagem', () => trocarMeuBoneco(() => escolherSprite('jogador')));
  const cheia = botao('Tela cheia', async () => {
    if (document.fullscreenElement) await document.exitFullscreen(); else await el.requestFullscreen();
  });

  // ----- a batalha ocupa a janela inteira; dá para sair e voltar -----
  const guardar = (v) => { try { sessionStorage.setItem('arena-solta', v); } catch { /* sem armazenamento */ } };
  let solta = false;
  try { solta = sessionStorage.getItem('arena-solta') === '1'; } catch { /* idem */ }
  function encaixar() {
    el.classList.toggle('janela-cheia', Boolean(combate) && !solta);
    voltar.hidden = !combate || !solta;
  }
  const sair = botao('Ver painéis e abas', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    solta = true; guardar('1'); opcoes.hidden = true; encaixar();
  });
  const voltar = botao('⛶ Voltar à tela de batalha', () => { solta = false; guardar('0'); encaixar(); }, { className: 'voltar-arena', hidden: true });

  const doMestre = [iniciativa, darVez, trocar, desfazer];
  const opcoes = h('div', { className: 'janela-ff opcoes', hidden: true },
    ehMestre ? [darVez, virar, trocar, desfazer] : [meuBoneco, virar], cheia, sair);
  const abrirOpcoes = h('button', { type: 'button', className: 'janela-ff abrir-opcoes', onclick: () => { opcoes.hidden = !opcoes.hidden; } },
    ehMestre ? '⚙ Mestre' : '⚙ Opções');
  iniciativa.classList.add('janela-ff', 'iniciativa');
  iniciativa.hidden = !ehMestre;
  palco.append(ficha, ordem, ultimo, rodada, abrirOpcoes, opcoes, hist, fora, grupo, ...(ehMestre ? [iniciativa] : []), ...turno.partes);
  const el = h('div', { className: 'arena-caixa' }, palco, ehMestre ? null : h('div', { className: 'linha barra-arena' }), voltar, janela, situacao);
  // Antes do combate o jogador já pode escolher o boneco.
  const barra = el.querySelector('.barra-arena');

  // Atalhos: 1 a 5 acionam o menu da vez.
  document.addEventListener('keydown', (e) => {
    if (!combate || !el.offsetParent && !el.classList.contains('janela-cheia')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest?.('input, textarea, select, dialog')) return;
    if (!palco.getClientRects().length) return;
    palco.querySelector(`.menu button[data-k="${e.key}"]`)?.click();
  });

  let animar;
  function lutador(p) {
    let l = lutadores.get(p.id);
    if (l) return l;
    const nome = h('span'), vida = h('i'), cond = h('small'), img = h('img', { alt: '', draggable: false });
    const botaoEl = h('button', { type: 'button', className: 'lutador ' + ladoDe(p), onclick: () => marcar(p.id) },
      h('span', { className: 'etiqueta' }, nome, cond, h('span', { className: 'vida' }, vida)), img);
    l = { el: botaoEl, nome, vida, cond, img };
    lutadores.set(p.id, l); palco.append(botaoEl);
    return l;
  }

  function carta(p) {
    let c = cartas.get(p.id);
    if (c) return c;
    const img = h('img', { alt: '', draggable: false }), nome = h('strong'), barras = h('div');
    const botaoEl = h('button', { type: 'button', className: 'janela-ff carta', onclick: () => marcar(p.id) },
      h('span', { className: 'rosto' }, img), nome, barras);
    c = { el: botaoEl, img, nome, barras };
    cartas.set(p.id, c); grupo.append(botaoEl);
    return c;
  }

  const pct = (atual, max) => Math.max(0, Math.min(100, atual / max * 100)) + '%';
  function barraDe(rotulo, atual, max, classe) {
    const i = h('i'); i.style.width = pct(atual, max);
    return h('div', { className: 'linha-barra' }, h('span', {}, rotulo), h('span', { className: 'vida ' + classe }, i), h('span', {}, `${atual}/${max}`));
  }

  function desenhar() {
    const presentes = new Set(), noGrupo = new Set();
    let sobra = 0;
    for (const lado of ['jogador', 'inimigo']) {
      // Ordem por nome: a iniciativa muda, a posição não. Se faltar vaga, saem primeiro os caídos.
      let doLado = gente.filter((p) => ladoDe(p) === lado).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
      if (doLado.length > VAGAS[lado].length) doLado.sort((a, b) => (b.vida_atual > 0) - (a.vida_atual > 0));
      sobra += Math.max(0, doLado.length - VAGAS[lado].length);
      doLado.slice(0, VAGAS[lado].length).forEach((p, i) => {
        presentes.add(p.id);
        const l = lutador(p), [x, y] = VAGAS[lado][i];
        Object.assign(l.el.style, { left: x + '%', top: y + '%', zIndex: Math.round(y / 10) });
        l.el.setAttribute('aria-label', `${p.nome}, vida ${p.vida_atual} de ${p.vida_max}`);
        l.el.dataset.nome = p.nome;
        l.el.classList.toggle('vez', p.id === combate.vez);
        l.el.classList.toggle('caido', p.vida_atual <= 0);
        l.nome.textContent = `${p.nome} ${p.vida_atual}/${p.vida_max}`;
        l.vida.style.width = pct(p.vida_atual, p.vida_max);
        l.cond.textContent = p.condicoes || '';
        pintarSprite(l.img, spriteDe(p.nome, lado), lado);
        if (lado !== 'jogador' || noGrupo.size >= 6) return;
        noGrupo.add(p.id);
        const c = carta(p);
        c.el.classList.toggle('vez', p.id === combate.vez);
        c.el.classList.toggle('caido', p.vida_atual <= 0);
        c.nome.textContent = (p.capitao ? '★ ' : '') + p.nome;
        c.barras.replaceChildren(barraDe('PV', p.vida_atual, p.vida_max, ''),
          ...(p.vigor_max ? [barraDe('Vg', p.vigor_atual, p.vigor_max, 'vigor-barra')] : []));
        pintarSprite(c.img, spriteDe(p.nome, lado), lado);
      });
    }
    for (const [id, l] of lutadores) if (!presentes.has(id)) { l.el.remove(); lutadores.delete(id); }
    for (const [id, c] of cartas) if (!noGrupo.has(id)) { c.el.remove(); cartas.delete(id); }
    fora.textContent = sobra ? `+${sobra} fora da tela` : '';
    marcar(lutadores.has(marcado) ? marcado : null);
  }

  // Fila da iniciativa; a lista já chega ordenada.
  function desenharOrdem() {
    const fila = combate.rodada ? gente.filter((p) => p.vida_atual > 0 && p.iniciativa !== null) : [];
    ordem.hidden = !fila.length;
    ordem.replaceChildren(...fila.map((p) => {
      const img = h('img', { alt: '' });
      pintarSprite(img, spriteDe(p.nome, ladoDe(p)), ladoDe(p));
      return h('button', { type: 'button', title: p.nome, 'aria-label': `Fila: ${p.nome}`,
        className: ladoDe(p) + (p.id === combate.vez ? ' vez' : ''), onclick: () => marcar(p.id) }, img);
    }));
  }

  async function renderizarCombate(atual, participantes = [], evs = []) {
    combate = atual; gente = participantes; eventos = evs;
    palco.hidden = !atual;
    doMestre.forEach((b) => { b.hidden = !atual || !ehMestre; });
    if (barra) {
      // Sem combate, o jogador escolhe e vira o boneco aqui embaixo; com combate, em "Opções".
      if (atual) opcoes.prepend(meuBoneco, virar); else barra.append(meuBoneco, virar);
      barra.hidden = Boolean(atual);
    }
    encaixar();
    if (!atual) {
      lutadores.forEach((l) => l.el.remove()); lutadores.clear(); marcado = null;
      cartas.forEach((c) => c.el.remove()); cartas.clear(); opcoes.hidden = true;
      mesa.renderizar(null);
      return;
    }
    desenhar();
    // Primeiro o dado; o golpe toca quando ele para.
    (animar ??= animador(palco, lutadores))(atual, mesa.renderizar(atual, gente, eventos));
    desenharOrdem();
    iniciativa.textContent = atual.rodada ? 'Nova iniciativa' : 'Rolar iniciativa (D10)';
    iniciativa.classList.toggle('primeira', !atual.rodada);
    rodada.textContent = atual.rodada ? `Rodada ${atual.rodada}` : atual.nome;
    const ator = gente.find((p) => p.id === atual.vez);
    if (ator) {
      const retrato = h('img', { alt: '' });
      pintarSprite(retrato, spriteDe(ator.nome, ladoDe(ator)), ladoDe(ator));
      ficha.replaceChildren(h('span', { className: 'rosto' }, retrato), h('div', {},
        h('strong', {}, `Vez de ${ator.nome}`), barraDe('PV', ator.vida_atual, ator.vida_max, ''),
        ator.vigor_max ? barraDe('Vg', ator.vigor_atual, ator.vigor_max, 'vigor-barra') : '',
        ator.condicoes ? h('small', {}, ator.condicoes) : ''));
    } else ficha.replaceChildren(h('strong', {}, 'Aguardando a iniciativa'));
    ultimo.textContent = eventos[0]?.texto ?? 'A batalha vai começar';
    hist.replaceChildren(...eventos.slice(0, 40).map((e) => h('li', { className: classeEvento(e.texto) }, e.texto)));
    await turno.renderizar(atual, gente);
  }

  async function renderizar() {
    try {
      const config = await exec(db.from('cena_config').select('fundo').eq('id', 1).maybeSingle());
      const escolhido = config?.fundo ?? 'fundo';
      palco.style.backgroundImage = `url(img/cena/${escolhido}.webp)`;
      // Endereço completo: o CSS resolveria um caminho relativo a partir da pasta css/.
      document.documentElement.style.setProperty('--fundo-cena', `url("${new URL(`img/cena/${escolhido}.webp`, document.baseURI)}")`);
      if (fundo && document.activeElement !== fundo) fundo.value = escolhido;
      await carregar();
      // Liga sozinho o boneco do jogador ao nome da ficha dele.
      const minha = pecas.find((p) => p.dono_id === perfil.id);
      if (!ehMestre && minha && !minha.quem) {
        const f = await exec(db.from('personagens').select('nome').eq('dono_id', perfil.id).limit(1));
        if (f[0]) await exec(tabela().update({ quem: f[0].nome }).eq('id', minha.id));
      }
      situacao.textContent = '';
    } catch (e) { situacao.textContent = 'Cena indisponível: ' + e.message; }
  }

  // ----- controles do mestre fora da tela -----
  const fundo = ehMestre ? h('select', {}, FUNDOS.map(([v, t]) => h('option', { value: v }, t))) : null;
  if (fundo) fundo.onchange = async () => {
    try { await exec(db.from('cena_config').update({ fundo: fundo.value }).eq('id', 1)); situacao.textContent = ''; }
    catch (e) { situacao.textContent = 'Cenário não salvo: ' + e.message; }
    atualizar();
  };
  const ajustes = ehMestre ? h('div', { className: 'linha' }, h('label', { className: 'campo' }, h('span', {}, 'Cenário'), fundo),
    botao('Apagar sprites importados', async () => {
      if (!confirm('Apagar os sprites importados pelo mestre? Os dos jogadores ficam.')) return;
      await exec(tabela().delete().is('dono_id', null)); dadosDe.clear(); atualizar();
    }, { className: 'perigo' })) : null;

  return { el, ajustes, renderizar, combate: renderizarCombate, escolherSprite, definirSprite, spriteDe };
}
