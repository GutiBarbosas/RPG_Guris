// Somente apresentação: reposiciona os campos já criados pela ficha. Não lê nem grava no banco.
import { h } from '../core/dom.js';
import { XP_NIVEL } from '../regras/regras.js';

const caixa = (titulo, ...filhos) => h('section', {}, h('h2', {}, titulo), ...filhos);
const guardar = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const ler = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };

export function montarLayout({ secoes, campos, extras, inventario, vantagens, talentos, sis, ehMestre, cartaz, trilha, mestreFicha }) {
  const [identidade, atributos, recursos, habilidades, historia] = secoes;
  recursos.append(sis.recursos);
  habilidades.prepend(sis.habilidades);

  const paineis = [['Golpes', habilidades], ['Evolução', caixa('Evolução', trilha, sis.progresso)], ['Haki', caixa('Haki', sis.destaque.haki)],
    ['Mochila', inventario], ['Vantagens', vantagens], ['História', historia],
    ['Dados', h('div', {}, identidade, caixa('Defesa e dinheiro', campos.defesa.el, campos.dinheiro.el, sis.extrato), extras)]];
  if (ehMestre) paineis.push(['Mestre', caixa('Ações do mestre', mestreFicha, sis.mestre)]);
  const botoes = paineis.map(([nome], i) => h('button', { type: 'button', role: 'tab', onclick: () => abrir(i) }, nome));
  function abrir(i) {
    guardar('aba-ficha', i);
    paineis.forEach(([, painel], j) => { painel.hidden = i !== j; botoes[j].setAttribute('aria-selected', String(i === j)); });
  }
  // Uma aba escondida com erro ou conflito de gravação fica marcada.
  paineis.forEach(([, painel], i) => new MutationObserver(() => {
    botoes[i].classList.toggle('alerta', Boolean(painel.querySelector('.estado.erro, .estado.conflito')));
  }).observe(painel, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }));
  const inicial = Number(ler('aba-ficha')) || 0;
  abrir(paineis[inicial] ? inicial : 0);

  // Topo: resumo de leitura rápida.
  const nome = h('strong', { className: 'n-nome' }), linha = h('span'), dinheiro = h('span'), def = h('b'), ini = h('b');
  const medidor = (classe) => {
    const texto = h('span'), cheio = h('i');
    return { el: h('div', { className: `n-medidor ${classe}` }, texto, h('div', {}, cheio)),
      por(rotulo, v, max) { texto.textContent = rotulo; cheio.style.width = `${max > 0 ? Math.max(0, Math.min(100, (100 * v) / max)) : 0}%`; } };
  };
  const vida = medidor('vida'), vigor = medidor('vigor'), xp = medidor('xp');

  // Pop-up do que falta para evoluir.
  const itensFalta = h('div'), proximo = h('p');
  const pop = h('dialog', { className: 'n-pop', 'aria-label': 'O que falta para evoluir' },
    h('h2', {}, 'O QUE FALTA PARA EVOLUIR'), itensFalta, proximo, h('button', { type: 'button', onclick: () => pop.close() }, 'Fechar'));
  const aviso = h('button', { type: 'button', className: 'n-falta', onclick: () => pop.showModal() });

  const topo = h('header', { className: 'n-topo' }, h('div', {}, nome, linha, dinheiro),
    h('div', { className: 'n-barras' }, vida.el, vigor.el, xp.el),
    h('div', {}, h('div', {}, 'DEF ', def), h('div', {}, 'Iniciativa ', ini)), aviso, pop);

  const pericias = caixa('Perícias', sis.pericias, campos.pericias.el);
  pericias.classList.add('n-pericias');
  const todas = h('button', { type: 'button', onclick: () => {
    todas.textContent = pericias.classList.toggle('todas') ? 'Só as treinadas' : 'Ver todas';
  } }, 'Ver todas');
  pericias.append(todas);

  const el = h('div', { className: 'ficha nova' },
    h('div', { className: 'modos' }, sis.topo),
    topo,
    h('div', { className: 'n-esq' }, cartaz, h('div', { className: 'f-vida' }, recursos), h('div', { className: 'f-atr' }, atributos)),
    h('div', { className: 'f-centro' }, h('div', { className: 'abas', role: 'tablist' }, botoes), paineis.map(([, painel]) => painel), pericias),
    h('div', { className: 'n-dir' }, h('div', { className: 'f-arte' }, sis.destaque.arte), caixa('Arma', sis.destaque.arma),
      talentos, caixa('Condições', sis.condicoes)));

  return {
    el,
    atualizar(p) {
      nome.textContent = p.nome;
      linha.textContent = [p.classe, p.raca, `Nível ${p.nivel}`].filter(Boolean).join(' · ');
      dinheiro.textContent = `฿ ${Number(p.dinheiro ?? 0).toLocaleString('pt-BR')}`;
      def.textContent = p.defesa ?? 0;
      ini.textContent = `${p.iniciativa_bonus >= 0 ? '+' : ''}${p.iniciativa_bonus ?? 0}`;
      vida.por(`Vida ${p.vida_atual}/${p.vida_max}`, p.vida_atual, p.vida_max);
      const d10 = p.sistema === 'd10';
      vigor.el.hidden = xp.el.hidden = !d10;
      vigor.por(`Vigor ${p.vigor_atual}/${p.vigor_max}`, p.vigor_atual, p.vigor_max);
      const meta = XP_NIVEL[p.nivel], base = XP_NIVEL[p.nivel - 1] ?? 0;
      xp.por(meta ? `XP: faltam ${meta - p.xp} para o nível ${p.nivel + 1}` : 'Nível máximo', meta ? p.xp - base : 1, meta ? meta - base : 1);
      proximo.textContent = meta ? `Próximo nível: faltam ${Math.max(0, meta - p.xp)} XP.` : 'Você chegou ao nível máximo.';
    },
    // faltas: [{ texto, aba }] ou { texto, acao }. O pop-up abre sozinho quando a lista muda.
    faltas(id, lista) {
      aviso.hidden = !lista.length;
      aviso.textContent = `❗ ${lista.length} ${lista.length === 1 ? 'coisa' : 'coisas'} para evoluir`;
      itensFalta.replaceChildren(...lista.map((f) => h('button', { type: 'button', onclick: () => {
        pop.close();
        if (f.acao) f.acao(); else abrir(paineis.findIndex(([n]) => n === f.aba));
      } }, `${f.texto} ▶`)));
      const marca = lista.map((f) => f.texto).join('|');
      if (lista.length && ler(`falta-${id}`) !== marca && !document.querySelector('dialog[open]') && el.offsetParent) {
        guardar(`falta-${id}`, marca); pop.showModal();
      }
      if (!lista.length && pop.open) pop.close();
    },
  };
}
