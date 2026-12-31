// Somente apresentação: reposiciona os campos já criados pela ficha. Não lê nem grava no banco.
import { h } from '../core/dom.js';

const caixa = (titulo, ...filhos) => h('section', {}, h('h2', {}, titulo), ...filhos);

export function montarLayout({ secoes, campos, extras, inventario, vantagens, sis, ehMestre, cartaz, trilha, mestreFicha }) {
  const [identidade, atributos, recursos, habilidades, historia] = secoes;
  const selo = h('span', { className: 'selo', title: 'Nível' });
  const barra = h('i');
  recursos.append(h('div', { className: 'barra' }, barra), sis.recursos);

  habilidades.prepend(trilha, sis.progresso, sis.habilidades);
  const paineis = [['Habilidades', habilidades], ['Inventário', inventario], ['Vantagens', vantagens], ['História', historia]];
  if (ehMestre) paineis.push(['Mestre', caixa('Ações do mestre', mestreFicha, sis.mestre)]);
  const botoes = paineis.map(([nome], i) => h('button', { type: 'button', role: 'tab', onclick: () => abrir(i) }, nome));
  function abrir(i) {
    try { sessionStorage.setItem('aba-ficha', i); } catch { /* armazenamento indisponível */ }
    paineis.forEach(([, painel], j) => { painel.hidden = i !== j; botoes[j].setAttribute('aria-selected', String(i === j)); });
  }
  // Uma aba escondida com erro ou conflito de gravação fica marcada.
  paineis.forEach(([, painel], i) => new MutationObserver(() => {
    botoes[i].classList.toggle('alerta', Boolean(painel.querySelector('.estado.erro, .estado.conflito')));
  }).observe(painel, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }));
  let inicial = 0;
  try { inicial = Number(sessionStorage.getItem('aba-ficha')) || 0; } catch { /* idem */ }
  abrir(paineis[inicial] ? inicial : 0);

  identidade.append(h('div', { className: 'moldura' }, cartaz, selo));
  const el = h('div', { className: 'ficha' },
    h('div', { className: 'modos' }, sis.topo),
    h('div', { className: 'f-arte' }, sis.destaque.arte),
    h('div', { className: 'f-id' }, identidade),
    h('div', { className: 'f-vida' }, recursos),
    h('div', { className: 'f-atr' }, atributos),
    h('div', { className: 'f-def' }, caixa('Defesa', campos.defesa.el)),
    h('div', { className: 'f-haki' }, caixa('Haki', sis.destaque.haki)),
    h('div', { className: 'f-tec' }, caixa('Técnicas', sis.destaque.tecnicas)),
    h('div', { className: 'f-arma' }, caixa('Arma', sis.destaque.arma)),
    h('div', { className: 'f-per' }, caixa('Perícias', sis.pericias, campos.pericias.el)),
    h('div', { className: 'f-centro' },
      h('div', { className: 'abas', role: 'tablist' }, botoes),
      paineis.map(([, painel]) => painel)),
    h('div', { className: 'f-lado' }, caixa('Dinheiro', campos.dinheiro.el, sis.extrato), extras,
      caixa('Condições', sis.condicoes)));

  return {
    el,
    atualizar(p) {
      selo.textContent = p.nivel;
      barra.style.width = `${p.vida_max > 0 ? Math.max(0, Math.min(100, (100 * p.vida_atual) / p.vida_max)) : 0}%`;
    },
  };
}
