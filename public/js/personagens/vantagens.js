// Aba Vantagens: o jogador pede, o mestre aprova. Os limites são conferidos no banco.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

const ICONES = {"dano": ".......##/......###/.....###./#...###../##.###.../.####..../..##...../.####..../##..##...", "pv": "........./.##...##./####.####/#########/#########/.#######./..#####../...###.../....#....", "acerto": "..#####../.#.....#./#..###..#/#.#...#.#/#.#.#.#.#/#.#...#.#/#..###..#/.#.....#./..#####..", "iniciativa": ".....###./....###../...###.../..######./.....##../....##.../...##..../..##...../..#......", "def": "#########/#########/####.####/###...###/####.####/.#######./..#####../...###.../....#....", "reducao": "#########/#.......#/#.#####.#/#.#####.#/#.#####.#/.#.###.#./..#.#.#../...#.#.../....#....", "vigor": "....#..../...##..../...###.../.#.####../.######../###.####./##...###./.#...##../..####...", "cura": "...###.../...###.../...###.../#########/#########/#########/...###.../...###.../...###...", "golpe": "....#..../....#..../...###.../#########/.#######./..#####../..#####../.###.###./.#.....#."};

export function vantagens(id, ehMestre) {
  const el = h('div');
  let cat, ruim = false, temFruta = false, sel, salvo, aprovadas = [], assinatura = '';
  const rpc = async (nome, args) => { await exec(db.rpc(nome, args)); atualizar(); };
  const igual = (a, b) => [...a].sort().join() === [...b].sort().join();

  const CORES = { Arsenal: '#ffcc2f', Briga: '#ff3b3b', 'Sobrevivência': '#2fe87a', 'Prodígio': '#3db8ff', Corpo: '#c58cff', Combate: '#ff8a3d', Mente: '#ff6fae', Mundo: '#9fb0ff' };
  const balao = h('div', { className: 'arv-balao', role: 'tooltip', hidden: true });
  const some = () => { balao.hidden = true; };
  addEventListener('scroll', some, true);
  let aviso = '';

  function desenhar() {
    const marcadas = (d) => cat.filter((v) => v.desvantagem === d && sel.has(v.id));
    const soma = (d) => marcadas(d).reduce((t, v) => t + v.pontos, 0);
    const livres = () => 4 + Math.min(soma(true), 6) - soma(false);
    const mudou = !igual(sel, salvo);
    const situacao = mudou ? 'Alterações não enviadas.' : igual(salvo, aprovadas) ? (salvo.length ? 'Aprovado pelo mestre.' : 'Nada escolhido.') : 'Aguardando o mestre.';
    const trava = (v) => {
      if (v.exige_fruta && !temFruta) return 'precisa ter Akuma no Mi';
      if (v.desvantagem) return marcadas(true).length >= 6 ? 'máximo de 6 desvantagens' : '';
      if (v.pontos > 1 && !marcadas(false).some((o) => o.arvore === v.arvore && o.pontos === v.pontos - 1)) return `ative antes uma de ${v.pontos - 1} ponto(s) nesta árvore`;
      if (v.pontos === 3 && marcadas(false).some((o) => o.pontos === 3)) return 'só 1 Lendária';
      return livres() < v.pontos ? 'faltam pontos: pegue uma desvantagem' : '';
    };
    const clicar = (v) => {
      aviso = '';
      if (sel.has(v.id)) sel.delete(v.id);
      else if (trava(v)) aviso = `${v.nome}: ${trava(v)}.`;
      else sel.add(v.id);
      desenhar();
    };
    const icone = (nome) => {
      const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
      s.setAttribute('viewBox', '0 0 9 9');
      (ICONES[nome] ?? ICONES.golpe).split('/').forEach((l, y) => [...l].forEach((c, x) => {
        if (c !== '#') return;
        const r = document.createElementNS(ns, 'rect');
        for (const [k, n] of [['x', x], ['y', y], ['width', 1], ['height', 1]]) r.setAttribute(k, n);
        s.append(r);
      }));
      return s;
    };
    const mostrar = (b, v) => {
      const falta = !sel.has(v.id) && trava(v);
      balao.replaceChildren(h('strong', {}, v.nome), h('p', {}, `${v.desvantagem ? 'Dá' : 'Custa'} ${v.pontos} ponto(s)`), h('p', {}, v.efeito),
        ...(v.historia ? [h('p', {}, `Na história: ${v.historia}`)] : []), ...(falta ? [h('p', {}, `Bloqueada: ${falta}.`)] : []));
      balao.hidden = false;
      const r = b.getBoundingClientRect(), alt = balao.offsetHeight;
      balao.style.left = `${Math.max(8, Math.min(innerWidth - 258, r.left - 73))}px`;
      balao.style.top = `${r.top > alt + 10 ? r.top - alt - 8 : r.bottom + 8}px`;
    };
    const no = (v) => {
      const on = sel.has(v.id);
      const b = h('button', { type: 'button', className: `arv-no${on ? ' on' : !v.desvantagem && trava(v) ? ' trava' : ''}`, onclick: () => clicar(v) },
        icone(v.icone), h('span', {}, v.nome));
      b.setAttribute('aria-pressed', on);
      b.onpointerenter = b.onfocus = () => mostrar(b, v);
      b.onpointerleave = b.onblur = some;
      return b;
    };
    const arvores = Object.keys(CORES).map((nome) => {
      const lista = cat.filter((v) => v.arvore === nome && v.desvantagem === ruim);
      if (!lista.length) return null;
      const col = h('div', { className: 'arv-col' }, h('h3', {}, nome), [1, 2, 3].filter((n) => lista.some((v) => v.pontos === n)).map((n) =>
        h('div', { className: 'arv-nivel' }, h('small', {}, `${ruim ? 'dá ' : ''}${n} pt`), lista.filter((v) => v.pontos === n).map(no))));
      col.style.setProperty('--c', CORES[nome]);
      return col;
    }).filter(Boolean);
    some();
    el.replaceChildren(
      h('p', { role: 'status' }, h('strong', {}, `Pontos livres: ${livres()}. Desvantagens: ${marcadas(true).length}/6. `), aviso || situacao),
      h('div', { className: 'linha' }, botao('Vantagens', () => { ruim = false; desenhar(); }), botao('Desvantagens', () => { ruim = true; desenhar(); })),
      h('div', { className: 'arv-cols' }, arvores),
      h('div', { className: 'linha' },
        botao(ehMestre ? 'Salvar e aprovar' : 'Enviar ao mestre', async () => {
          await exec(db.rpc('salvar_vantagens', { p_id: id, p_ids: [...sel] }));
          if (ehMestre) await exec(db.rpc('aprovar_vantagens', { p_id: id }));
          salvo = [...sel]; atualizar();
        }),
        ehMestre && !mudou && !igual(salvo, aprovadas) ? botao('Aprovar pedido', () => rpc('aprovar_vantagens', { p_id: id })) : null,
        ehMestre ? botao('Nova sessão (renova os usos de todos)', () => rpc('nova_sessao', {})) : null,
        mudou ? botao('Desfazer', () => { sel = new Set(salvo); desenhar(); }) : null),
      balao);
  }

  return {
    el,
    async renderizar(p) {
      temFruta = Boolean(p.fruta_id);
      if (p.sistema !== 'd10') { el.textContent = 'Monte o personagem para escolher vantagens.'; assinatura = ''; return; }
      let linha;
      try {
        cat ??= await exec(db.from('vantagens').select('*').order('categoria').order('nome'));
        linha = await exec(db.from('vantagens_ficha').select('*').eq('personagem_id', id).maybeSingle());
      } catch (e) { el.textContent = 'Vantagens indisponíveis. Confira se a migração 029 foi aplicada. ' + e.message; return; }
      const nova = JSON.stringify(linha);
      if (nova + temFruta === assinatura) return;
      // Não apaga o que a pessoa está escolhendo quando chega uma atualização.
      const editando = sel && !igual(sel, salvo);
      assinatura = nova + temFruta; salvo = linha?.pedido ?? []; aprovadas = linha?.aprovadas ?? [];
      if (!editando) sel = new Set(salvo);
      desenhar();
    },
  };
}
