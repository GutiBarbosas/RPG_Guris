// Criação em 4 passos. Só monta as escolhas; quem valida e calcula é o banco (montar_personagem).
import { h, botao } from '../core/dom.js';
import { balao, fechar } from '../core/balao.js';
import { ATRIBUTOS, PONTOS, modificador, atributosIniciais } from '../regras/regras.js';
import { ATRIBUTO, sinal, contaAtributo, derivados, conta } from './explicar.js';

const PASSOS = ['Classe', 'Raça', 'Atributos', 'Revisão'];
// Distribuição sugerida dos 8 pontos para cada classe.
export const SUGESTAO = {
  espadachim: { forca: 4, destreza: 2, constituicao: 2 }, combatente: { forca: 4, constituicao: 3, destreza: 1 },
  atirador: { destreza: 4, constituicao: 2, sabedoria: 2 }, navegador: { sabedoria: 4, destreza: 2, constituicao: 2 },
  medico: { inteligencia: 4, constituicao: 2, sabedoria: 2 }, engenheiro: { inteligencia: 4, constituicao: 2, destreza: 2 },
  cozinheiro: { forca: 4, constituicao: 2, destreza: 2 }, musico: { carisma: 4, constituicao: 2, destreza: 2 },
  capitao: { carisma: 4, forca: 2, constituicao: 2 },
  arqueologo: { inteligencia: 4, sabedoria: 2, constituicao: 2 },
  carpinteiro: { forca: 4, constituicao: 2, inteligencia: 2 },
  timoneiro: { sabedoria: 4, forca: 2, constituicao: 2 },
  samurai: { forca: 4, constituicao: 3, destreza: 1 },
  ninja: { destreza: 4, constituicao: 2, carisma: 2 },
  agente: { destreza: 4, forca: 2, constituicao: 2 },
  cientista: { inteligencia: 4, constituicao: 2, destreza: 2 },
  domador: { carisma: 4, sabedoria: 2, constituicao: 2 },
  ladrao: { destreza: 4, carisma: 2, constituicao: 2 },
};

export function criacao() {
  const el = h('details', { className: 'cartao criacao' });
  const titulo = h('summary');
  const corpo = h('div');
  el.append(titulo, corpo);
  let e = null, origem = '', ctx = null;

  const classe = () => ctx.cat.classes.find((c) => c.id === e.classe);
  const raca = () => ctx.cat.racas.find((r) => r.id === e.raca);
  const gastos = () => Object.values(e.pontos).reduce((a, b) => a + b, 0);
  const bonus = (k) => (e.aClasse === k ? 2 : 0) + (e.aRaca === k ? 1 : 0);
  const habs = (orig, dono) => ctx.cat.habilidades.filter((x) => x.origem === orig && x.dono === dono);

  // Mantém os bônus dentro do que a classe e a raça permitem, sem passar de 16.
  function ajustar() {
    if (!classe()) return;
    if (!classe().atributos.includes(e.aClasse)) e.aClasse = classe().atributos[0];
    const serve = (k) => 10 + e.pontos[k] + (e.aClasse === k ? 2 : 0) < 16;
    if (!raca().atributos.includes(e.aRaca) || !serve(e.aRaca)) {
      // Para humanos (qualquer atributo), prefere o que a sugestão da classe mais usa.
      const ordem = [...raca().atributos].sort((a, b) => (SUGESTAO[e.classe]?.[b] ?? 0) - (SUGESTAO[e.classe]?.[a] ?? 0));
      e.aRaca = ordem.find(serve) ?? raca().atributos[0];
    }
  }
  const erro = () => {
    try { atributosIniciais(e.pontos, e.aClasse, e.aRaca); return ''; } catch (x) { return x.message; }
  };
  function hipotetico() {
    const atr = Object.fromEntries(ATRIBUTOS.map(([k]) => [k, 10 + e.pontos[k] + bonus(k)]));
    return { ...ctx.p, ...atr, classe_id: e.classe, raca_id: e.raca, attr_classe: e.aClasse, attr_raca: e.aRaca,
      distribuicao: e.pontos, melhorias: {}, bonus_mestre: [], especializacao_id: null, efeitos: {} };
  }

  function habilidade(x, quando = `Nível ${x.nivel}`) {
    return h('li', {}, h('strong', {}, x.nome), h('span', { className: 'suave' }, ` ${quando} · ${x.vigor ? `${x.vigor} de Vigor` : 'passiva'}`), h('div', {}, x.descricao));
  }
  function cartoes(rotulo, itens, escolhido, escolher, conteudo) {
    return h('div', { className: 'cartoes', role: 'group', 'aria-label': rotulo }, itens.map((i) => {
      const b = h('button', { type: 'button', className: 'opcao', 'aria-pressed': String(i.id === escolhido),
        onclick: () => { escolher(i.id); desenhar(); } }, conteudo(i));
      b.dataset.id = i.id;
      return b;
    }));
  }

  const telas = [
    () => [
      h('p', {}, 'Como você quer lutar? Toque em uma classe para ver o que ela faz.'),
      cartoes('Escolher classe', ctx.cat.classes, e.classe, (id) => { e.classe = id; e.aClasse = null; e.aRaca = null; },
        (c) => [h('strong', {}, c.nome), h('span', {}, c.descricao)]),
      classe() ? h('div', { className: 'detalhe' },
        h('h3', {}, classe().nome),
        h('p', {}, `Vida base ${classe().pv} · Vigor base ${classe().vigor}`),
        h('p', {}, `Já começa treinado em ${classe().pericias.map((i) => ctx.cat.pericias.find((x) => x.id === i)?.nome).join(', ')}.`),
        h('p', {}, `✔ ${classe().vantagens}`), h('p', {}, `✘ ${classe().limitacoes}`),
        h('h3', {}, 'Habilidades que você vai ganhar'),
        h('ul', {}, [...habs('classe', e.classe), ...habs('tecnica', '')].sort((a, b) => a.nivel - b.nivel).map((x) => habilidade(x))),
        h('p', { className: 'suave' }, 'No nível 5 você escolhe uma especialização:'),
        h('ul', {}, habs('especializacao', e.classe).map((x) => habilidade(x)))) : null,
    ],
    () => [
      h('p', {}, 'De que povo você é?'),
      cartoes('Escolher raça', ctx.cat.racas, e.raca, (id) => { e.raca = id; e.aRaca = null; },
        (r) => [h('strong', {}, r.nome), h('span', {}, r.descricao)]),
      raca() ? h('div', { className: 'detalhe' },
        h('h3', {}, raca().nome),
        h('p', {}, `+1 em ${raca().atributos.length === 6 ? 'qualquer atributo' : raca().atributos.map((k) => ATRIBUTO[k].nome).join(' ou ')}`),
        h('ul', {}, habs('raca', e.raca).map((x) => habilidade(x, 'Desde o início'))),
        raca().limitacoes ? h('p', {}, `✘ ${raca().limitacoes}`) : null) : null,
    ],
    () => {
      const restam = PONTOS - gastos();
      const escolha = (rotulo, lista, valor, muda) => {
        const s = h('select', { 'aria-label': rotulo }, lista.map((k) => h('option', { value: k }, ATRIBUTO[k].nome)));
        s.value = valor;
        s.addEventListener('change', () => { muda(s.value); desenhar(); });
        return h('label', { className: 'campo' }, h('span', {}, rotulo), s);
      };
      return [
        h('p', {}, `Todos começam em 10. Distribua ${PONTOS} pontos (até +4 em cada).`),
        h('div', { className: 'linha' },
          h('strong', { className: 'restam', role: 'status' }, restam ? `Faltam ${restam} ${restam === 1 ? 'ponto' : 'pontos'}` : 'Todos os pontos usados ✔'),
          h('button', { type: 'button', onclick: () => {
            e.pontos = Object.fromEntries(ATRIBUTOS.map(([k]) => [k, SUGESTAO[e.classe]?.[k] ?? 0]));
            e.aClasse = null; e.aRaca = null; ajustar(); desenhar();
          } }, `Sugestão para ${classe().nome}`),
          h('button', { type: 'button', onclick: () => { for (const k in e.pontos) e.pontos[k] = 0; desenhar(); } }, 'Zerar')),
        h('div', { className: 'linha' },
          escolha('Bônus da classe (+2)', classe().atributos, e.aClasse, (v) => { e.aClasse = v; }),
          escolha('Bônus da raça (+1)', raca().atributos, e.aRaca, (v) => { e.aRaca = v; })),
        h('div', { className: 'distribuir' }, ATRIBUTOS.map(([k, n]) => {
          const final = 10 + e.pontos[k] + bonus(k);
          const passo = (d, rotulo, travado) => h('button', { type: 'button', 'aria-label': rotulo, disabled: travado,
            onclick: () => { e.pontos[k] += d; desenhar(); } }, d > 0 ? '+' : '−');
          const linha = h('div', { className: 'atributo' },
            h('span', {}, n, classe().atributos.includes(k) ? h('em', {}, ' ★ da classe') : null),
            passo(-1, `Tirar 1 de ${n}`, e.pontos[k] <= 0),
            h('strong', {}, `${final} (${sinal(modificador(final))})`),
            passo(1, `Pôr 1 em ${n}`, e.pontos[k] >= 4 || restam <= 0 || final >= 16));
          const h2 = hipotetico();
          balao(linha, n, () => ({ titulo: `${n} ${final}`, blocos: [[null, ATRIBUTO[k].resumo],
            ['Serve para', [`Testes de ${ctx.cat.pericias.filter((s) => s.atributo === k).map((s) => s.nome).join(', ') || n}`, ...ATRIBUTO[k].usa]],
            ['De onde vem', contaAtributo(k, h2, ctx.cat)]] }));
          return linha;
        })),
        erro() && !restam ? h('p', { className: 'estado erro' }, erro()) : null,
      ];
    },
    () => {
      const p = hipotetico(), d = derivados(p, ctx.cat, ctx.itens);
      const passivas = [...habs('classe', e.classe), ...habs('raca', e.raca)].filter((x) => x.nivel <= p.nivel);
      return [
        h('h3', {}, `${raca().nome} ${classe().nome}, nível ${p.nivel}`),
        h('p', {}, ATRIBUTOS.map(([k, n]) => `${n} ${p[k]} (${sinal(modificador(p[k]))})`).join(' · ')),
        h('div', { className: 'resumo' }, [['Vida', d.vida_max], ['Vigor', d.vigor_max], ['Defesa', d.defesa], ['Iniciativa', d.iniciativa_bonus]].map(([n, v]) => {
          const q = h('div', {}, h('span', {}, n), h('strong', {}, n === 'Iniciativa' ? sinal(v.total) : v.total));
          balao(q, n, () => ({ titulo: `${n} ${v.total}`, blocos: [['De onde vem', conta(v.partes)]] }));
          return q;
        })),
        h('h3', {}, 'Você começa com'),
        h('ul', {}, passivas.map((x) => habilidade(x))),
        ctx.p.sistema === 'd10' ? h('p', { className: 'estado erro' }, 'Refazer apaga perícias extras e escolhas de evolução.') : null,
      ];
    },
  ];

  const pronto = (i) => [Boolean(classe()), Boolean(raca()), Boolean(classe() && raca()) && !erro()][i] ?? true;

  function desenhar() {
    // Guarda o foco para o teclado não se perder a cada clique.
    const foco = corpo.contains(document.activeElement)
      ? [document.activeElement.getAttribute('aria-label'), document.activeElement.dataset.id] : null;
    fechar();
    ajustar();
    const ultimo = e.passo === PASSOS.length - 1;
    corpo.replaceChildren(
      h('ol', { className: 'passos' }, PASSOS.map((n, i) => h('li', {},
        h('button', { type: 'button', 'aria-current': i === e.passo ? 'step' : 'false',
          disabled: ![...Array(i).keys()].every(pronto), onclick: () => { e.passo = i; desenhar(); } }, `${i + 1}. ${n}`)))),
      ...telas[e.passo]().flat().filter(Boolean),
      h('div', { className: 'navegar' },
        e.passo ? h('button', { type: 'button', onclick: () => { e.passo -= 1; desenhar(); } }, '← Voltar') : h('span'),
        ultimo ? botao('Confirmar personagem', async () => {
          if (ctx.p.sistema === 'd10' && !confirm('Refazer apaga perícias extras e escolhas de evolução. Continuar?')) return;
          await ctx.confirmar({ p_classe: e.classe, p_raca: e.raca, p_attr_classe: e.aClasse, p_attr_raca: e.aRaca, p_distribuicao: e.pontos });
        }, { className: 'avancar' })
          : h('button', { type: 'button', className: 'avancar', disabled: !pronto(e.passo),
            onclick: () => { e.passo += 1; desenhar(); el.scrollIntoView({ block: 'start' }); } }, 'Continuar →')));
    if (foco && (foco[0] || foco[1])) {
      const alvo = [...corpo.querySelectorAll('button,select')].find((c) => (foco[1] ? c.dataset.id === foco[1] : c.getAttribute('aria-label') === foco[0]));
      alvo?.focus({ preventScroll: true });
    }
  }

  return {
    el,
    /** Recebe os dados do banco sem apagar o que a pessoa já escolheu. */
    atualizar(novo) {
      ctx = novo;
      const { p } = novo;
      const virgem = p.sistema === 'livre' && p.nivel === 1 && p.xp === 0 && ATRIBUTOS.every(([k]) => p[k] === 10);
      const assinatura = JSON.stringify([p.sistema, p.classe_id, p.raca_id, p.attr_classe, p.attr_raca, p.distribuicao]);
      const refeito = assinatura !== origem;
      if (refeito) {
        origem = assinatura;
        e = { passo: 0, classe: p.classe_id ?? null, raca: p.raca_id ?? 'humano', aClasse: p.attr_classe, aRaca: p.attr_raca,
          pontos: Object.fromEntries(ATRIBUTOS.map(([k]) => [k, p.distribuicao?.[k] ?? 0])) };
        el.open = virgem;
      }
      titulo.textContent = p.sistema === 'd10' ? 'Refazer personagem (mestre)' : 'Monte seu personagem em 4 passos';
      const visto = JSON.stringify([assinatura, p.nivel, novo.cat, novo.itens]);
      if (refeito || visto !== el.dataset.visto) { el.dataset.visto = visto; desenhar(); }
    },
  };
}
