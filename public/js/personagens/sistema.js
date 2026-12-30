// Ficha no sistema D10: criação, números derivados, perícias, habilidades, evolução e ações do mestre.
// Os cálculos vêm do banco; aqui só há apresentação e chamadas às funções.
import { db, exec } from '../core/supabase.js';
import { h, botao, quando } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { dica, PERICIA } from './explicar.js';
import { ATRIBUTOS, DIFICULDADES, XP_NIVEL, PONTOS, modificador, atributosIniciais, pvMaximo, vigorMaximo, defesa } from '../regras/regras.js';

export const NOME_ATRIBUTO = Object.fromEntries(ATRIBUTOS);
const ORIGEM = { classe: 'Classe', especializacao: 'Especialização', raca: 'Raça', tecnica: 'Técnicas especiais', fruta: 'Akuma no Mi', haki: 'Haki' };
const sinal = (n) => (n >= 0 ? `+${n}` : String(n));
const rpc = async (nome, args) => { const r = await exec(db.rpc(nome, args)); atualizar(); return r; };
export const selecao = (rotulo, pares, valor) => {
  const s = h('select', { 'aria-label': rotulo }, pares.map(([v, t]) => h('option', { value: v }, t)));
  if (valor !== undefined && pares.some(([v]) => String(v) === String(valor))) s.value = valor;
  return s;
};
const rotulado = (rotulo, el) => h('label', { className: 'campo' }, h('span', {}, rotulo), el);

/** Só redesenha quando os dados mudam, para não desfazer o que a pessoa está escolhendo. */
function bloco() {
  const el = h('div');
  el.addEventListener('input', (e) => { e.target.dataset.tocado = '1'; });
  let assinatura = '';
  return { el, desenhar(dados, fn) {
    const nova = JSON.stringify(dados);
    if (nova === assinatura) return;
    assinatura = nova;
    // Mantém o que a pessoa já escolheu ou digitou ao redesenhar (o bloco atualiza sozinho).
    const chave = (c) => c.getAttribute('aria-label') || c.closest('label')?.firstChild?.textContent;
    const antes = [...el.querySelectorAll('select,input[type=number]')].map((c) => [chave(c), c.value, c.dataset.tocado]);
    el.replaceChildren(...[fn()].flat().filter(Boolean));
    for (const c of el.querySelectorAll('select,input[type=number]')) {
      const v = antes.find(([k, , tocado]) => tocado && k === chave(c));
      if (v && (c.tagName !== 'SELECT' || [...c.options].some((o) => o.value === v[1]))) { c.value = v[1]; c.dataset.tocado = '1'; }
    }
  } };
}

export async function carregarCatalogo() {
  const nomes = ['classes', 'racas', 'pericias', 'frutas', 'haki_tipos', 'condicoes', 'equipamentos', 'habilidades'];
  const consulta = (n) => (n === 'habilidades' ? db.from(n).select('*').order('nivel').order('id') : db.from(n).select('*').order('id'));
  const dados = await Promise.all(nomes.map((n) => exec(consulta(n))));
  return Object.fromEntries(nomes.map((n, i) => [n, dados[i]]));
}

function criacao(id, p, cat, ehMestre) {
  const virgem = p.sistema === 'livre' && p.nivel === 1 && p.xp === 0 && ATRIBUTOS.every(([k]) => p[k] === 10);
  if (!ehMestre && !virgem) {
    return p.sistema === 'livre' ? h('p', { className: 'suave' }, 'Ficha em modo livre. Peça ao mestre para montá-la no sistema D10.') : null;
  }
  const classe = selecao('Escolher classe', cat.classes.map((c) => [c.id, c.nome]), p.classe_id ?? undefined);
  const raca = selecao('Escolher raça', cat.racas.map((r) => [r.id, r.nome]), p.raca_id ?? 'humano');
  const aClasse = h('select', { 'aria-label': 'Bônus da classe (+2)' });
  const aRaca = h('select', { 'aria-label': 'Bônus da raça (+1)' });
  const pontos = Object.fromEntries(ATRIBUTOS.map(([k, n]) => [k,
    h('input', { type: 'number', min: 0, max: 4, value: p.distribuicao?.[k] ?? 0, 'aria-label': `Pontos: ${n}` })]));
  const info = h('div', { className: 'cartao' });
  const previa = h('p', { role: 'status' });
  const dist = () => Object.fromEntries(ATRIBUTOS.map(([k]) => [k, Number(pontos[k].value) || 0]));

  function calcular() {
    const c = cat.classes.find((x) => x.id === classe.value);
    const gastos = Object.values(dist()).reduce((a, b) => a + b, 0);
    try {
      const a = atributosIniciais(dist(), aClasse.value, aRaca.value);
      previa.textContent = `Prévia: ${ATRIBUTOS.map(([k, n]) => `${n} ${a[k]} (${sinal(modificador(a[k]))})`).join(' · ')} — antes das passivas: PV ${pvMaximo(c.pv, a.constituicao, 1)}, Vigor ${vigorMaximo(c.vigor, a.constituicao, a.sabedoria, 1)}, DEF ${defesa(a.destreza)}`;
    } catch (e) { previa.textContent = `${e.message} Restam ${PONTOS - gastos} pontos.`; }
  }
  function trocar() {
    const c = cat.classes.find((x) => x.id === classe.value), r = cat.racas.find((x) => x.id === raca.value);
    const opcoes = (s, l) => { const v = s.value; s.replaceChildren(...l.map((k) => h('option', { value: k }, NOME_ATRIBUTO[k]))); if (l.includes(v)) s.value = v; };
    opcoes(aClasse, c.atributos); opcoes(aRaca, r.atributos);
    const habs = (origem, dono) => cat.habilidades.filter((x) => x.origem === origem && x.dono === dono);
    info.replaceChildren(
      h('strong', {}, `${c.nome}: `), c.descricao,
      h('div', {}, `PV base ${c.pv} · Vigor base ${c.vigor} · Treinado em ${c.pericias.map((i) => cat.pericias.find((x) => x.id === i)?.nome).join(', ')}`),
      h('div', {}, `Vantagem: ${c.vantagens}`), h('div', {}, `Limitação: ${c.limitacoes}`),
      h('div', { className: 'suave' }, 'Evolução: ' + habs('classe', c.id).map((x) => `nível ${x.nivel} ${x.nome}`).join(' · ')
        + ' · nível 5: ' + habs('especializacao', c.id).map((x) => x.nome).join(' ou ')),
      h('hr'), h('strong', {}, `${r.nome}: `), r.descricao,
      h('div', {}, habs('raca', r.id).map((x) => `${x.nome}: ${x.descricao}`)),
      r.limitacoes ? h('div', {}, `Limitação: ${r.limitacoes}`) : null);
    calcular();
  }
  for (const s of [classe, raca]) s.addEventListener('change', trocar);
  for (const s of [aClasse, aRaca, ...Object.values(pontos)]) s.addEventListener('input', calcular);
  trocar();

  return h('details', { className: 'cartao criacao', open: virgem },
    h('summary', {}, p.sistema === 'd10' ? 'Refazer personagem (mestre)' : 'Montar personagem no sistema D10'),
    h('div', { className: 'linha' }, rotulado('Escolher classe', classe), rotulado('Escolher raça', raca)),
    info,
    h('div', { className: 'linha' }, rotulado('Bônus da classe (+2)', aClasse), rotulado('Bônus da raça (+1)', aRaca)),
    h('p', {}, `Distribua ${PONTOS} pontos (base 10, máximo 14 antes dos bônus).`),
    h('div', { className: 'grade' }, ATRIBUTOS.map(([k, n]) => rotulado(`Pontos: ${n}`, pontos[k]))),
    previa,
    botao('Confirmar personagem', async () => {
      if (p.sistema === 'd10' && !confirm('Refazer apaga perícias extras e escolhas de evolução. Continuar?')) return;
      await rpc('montar_personagem', { p_id: id, p_classe: classe.value, p_raca: raca.value,
        p_attr_classe: aClasse.value, p_attr_raca: aRaca.value, p_distribuicao: dist() });
    }));
}

export function sistema(id, ehMestre) {
  const topo = bloco(), recursos = bloco(), pericias = bloco(), habilidades = bloco(),
    progresso = bloco(), condicoes = bloco(), extrato = bloco(), mestre = bloco();
  const resultado = h('p', { role: 'status', className: 'resultado' });
  const dificuldade = selecao('Dificuldade', DIFICULDADES.map(([n, v]) => [v, `${n} (${v})`]), 11);

  async function testar(alvo) {
    const r = await rpc('testar', { p_id: id, p_alvo: alvo, p_dificuldade: Number(dificuldade.value) });
    resultado.textContent = `D10 ${r.resultados[0]} ${sinal(r.modificador)} = ${r.total} — ${r.descricao}`;
  }

  return {
    topo: topo.el, recursos: recursos.el, habilidades: habilidades.el, progresso: progresso.el,
    condicoes: condicoes.el, extrato: extrato.el, mestre: mestre.el,
    pericias: h('div', {}, rotulado('Dificuldade do teste', dificuldade), resultado, pericias.el),
    async renderizar(p, cat) {
      const d10 = p.sistema === 'd10';
      topo.desenhar([p.sistema, p.classe_id, p.raca_id, p.nivel, p.xp, p.distribuicao, cat], () => criacao(id, p, cat, ehMestre));
      const [profs, habs, hakis, pend, trans] = await Promise.all([
        exec(db.from('proficiencias').select('*').eq('personagem_id', id)),
        d10 ? exec(db.rpc('habilidades_de', { p_id: id })) : [],
        exec(db.from('haki_personagem').select('*').eq('personagem_id', id)),
        d10 ? exec(db.rpc('pendencias', { p_id: id })) : null,
        exec(db.from('transacoes').select('*').eq('personagem_id', id).order('id', { ascending: false }).limit(10)),
      ]);
      const grau = new Map(profs.map((x) => [x.pericia_id, x.grau]));
      const nomeHaki = (i) => cat.haki_tipos.find((t) => t.id === i)?.nome ?? i;

      recursos.desenhar([d10, p.vigor_atual, p.vigor_max, p.iniciativa_bonus, p.destreza, hakis], () => d10 && [
        h('div', { className: 'numeros' },
          h('div', {}, h('span', {}, 'Vigor'), h('strong', { className: 'vigor' }, `${p.vigor_atual}/${p.vigor_max}`),
            dica('Vigor: energia para habilidades.', 'Base da classe + nível + maior modificador entre CON e SAB + passivas e equipamento.')),
          h('div', {}, h('span', {}, 'Iniciativa'), h('strong', {}, sinal(p.iniciativa_bonus)),
            dica('Iniciativa: ordem dos turnos (D10 + bônus).', `DES ${sinal(modificador(p.destreza))} · passivas/equipamento ${sinal(p.iniciativa_bonus - modificador(p.destreza))}`))),
        h('div', { className: 'suave' }, hakis.length ? hakis.map((k) => `${nomeHaki(k.haki_id)} (nível ${k.nivel})`).join(' · ') : 'Haki: ainda não despertado')]);

      pericias.desenhar([d10, profs, ATRIBUTOS.map(([k]) => p[k]), cat.pericias], () => (d10
        ? [...new Set(cat.pericias.map((s) => s.grupo))].map((grupo) => h('div', {}, h('h3', {}, grupo),
          cat.pericias.filter((s) => s.grupo === grupo).map((s) => {
            const g = grau.get(s.id) || 0;
            const m = modificador(p[s.atributo]);
            return h('div', { className: 'com-dica' }, botao(`${s.nome} ${sinal(m + g)}${g === 4 ? ' ★★' : g === 2 ? ' ★' : ''}`,
              () => testar(s.id), { className: 'pericia', title: `${NOME_ATRIBUTO[s.atributo]}. Toque para rolar.` }),
            dica(PERICIA[s.id] ?? s.nome, `${NOME_ATRIBUTO[s.atributo]} ${sinal(m)}${g ? ` · ${g === 4 ? 'especialista' : 'treinado'} +${g}` : ' · sem treino'}`));
          }))).concat(h('h3', {}, 'Testes de atributo'), ...ATRIBUTOS.map(([k, n]) =>
          botao(`${n} ${sinal(modificador(p[k]))}`, () => testar(k), { className: 'pericia' })))
        : h('p', { className: 'suave' }, 'Disponível depois de montar o personagem.')));

      habilidades.desenhar([habs, p.fruta_id, cat.frutas], () => {
        const fruta = cat.frutas.find((f) => f.id === p.fruta_id);
        return Object.entries(ORIGEM).map(([origem, titulo]) => {
          const l = habs.filter((x) => x.origem === origem);
          if (!l.length) return null;
          return h('div', {}, h('h3', {}, origem === 'fruta' && fruta ? `${titulo}: ${fruta.nome} (${fruta.categoria})` : titulo),
            origem === 'fruta' && fruta ? h('p', { className: 'suave' }, `${fruta.descricao} ${fruta.limitacoes}`) : null,
            l.map((x) => h('div', { className: 'cartao' }, h('strong', {}, x.nome),
              h('span', { className: 'suave' }, ` nível ${x.nivel}${x.vigor ? ` · ${x.vigor} de Vigor` : ''}${x.efeito.tipo === 'passivo' ? ' · passiva' : ''}`),
              h('div', {}, x.descricao),
              h('div', { className: 'suave' }, `Vem de: ${titulo}, ${origem === 'haki' ? 'domínio' : 'nível'} ${x.nivel}`))));
        });
      });

      progresso.desenhar([d10, p.nivel, p.xp, pend, profs, p.classe_id, ATRIBUTOS.map(([k]) => p[k])], () => {
        if (!d10) return null;
        const prox = XP_NIVEL[p.nivel];
        const escolha = (tipo, texto, pares) => {
          if (!pend[tipo] || !pares.length) return null;
          const s = selecao(texto, pares);
          return h('div', { className: 'linha' }, rotulado(`${texto} (${pend[tipo]})`, s),
            botao('Escolher', () => rpc('evoluir', { p_id: id, p_tipo: tipo, p_valor: s.value })));
        };
        return [h('p', {}, prox ? `Nível ${p.nivel} · ${p.xp}/${prox} XP para o nível ${p.nivel + 1}` : `Nível máximo · ${p.xp} XP`),
          escolha('pericia', 'Nova perícia treinada', cat.pericias.filter((s) => !grau.has(s.id)).map((s) => [s.id, s.nome])),
          escolha('atributo', '+1 em atributo', ATRIBUTOS.filter(([k]) => p[k] < 18)),
          escolha('especializacao', 'Especialização de classe', cat.habilidades.filter((x) => x.origem === 'especializacao' && x.dono === p.classe_id).map((x) => [x.id, `${x.nome}: ${x.descricao}`])),
          escolha('expertise', 'Tornar-se especialista', cat.pericias.filter((s) => grau.get(s.id) === 2).map((s) => [s.id, s.nome]))];
      });

      condicoes.desenhar([p.efeitos, cat.condicoes], () => {
        const ativas = Object.entries(p.efeitos?.cond ?? {});
        if (!ativas.length) return h('p', { className: 'suave' }, 'Nenhuma condição ativa.');
        return ativas.map(([cid, turnos]) => {
          const c = cat.condicoes.find((x) => x.id === cid);
          return h('div', { className: 'cartao' }, h('strong', {}, c?.nome ?? cid),
            h('span', { className: 'suave' }, c?.duracao ? ` · ${turnos} turno(s)` : ' · até ser removida'), h('div', {}, c?.descricao ?? ''));
        });
      });

      extrato.desenhar(trans, () => trans.length ? h('details', {}, h('summary', {}, 'Histórico de dinheiro'),
        h('ul', { className: 'historico' }, trans.map((t) => h('li', {}, `${t.valor > 0 ? '+' : ''}${t.valor} (saldo ${t.saldo}) `,
          h('span', { className: 'suave' }, quando(t.criado_em)))))) : null);

      mestre.desenhar(ehMestre ? [d10, p.fruta_id, cat.frutas, cat.equipamentos.length, profs, hakis] : [], () => {
        if (!ehMestre) return null;
        if (!d10) return h('p', { className: 'suave' }, 'Monte o personagem no sistema D10 para usar estas ações.');
        const xp = h('input', { type: 'number', value: 50, 'aria-label': 'XP a conceder' });
        const fruta = selecao('Akuma no Mi', [['', 'Nenhuma'], ...cat.frutas.map((f) => [f.id, f.nome])], p.fruta_id ?? '');
        const haki = selecao('Haki a ensinar', cat.haki_tipos.map((t) => [t.id, t.nome]));
        const nivelHaki = selecao('Domínio', [[0, 'Remover'], [1, '1'], [2, '2'], [3, '3']], 1);
        const forcar = h('input', { type: 'checkbox' });
        const equip = selecao('Equipamento do catálogo', cat.equipamentos.filter((e) => e.id !== 'desarmado').map((e) => [e.id, `${e.nome} (${e.raridade})`]));
        const per = selecao('Perícia', cat.pericias.map((s) => [s.id, s.nome]));
        const g = selecao('Grau', [[0, 'Sem treino'], [2, 'Treinado'], [4, 'Especialista']], 2);
        const cond = selecao('Condição', cat.condicoes.map((c) => [c.id, c.nome]));
        return [
          h('div', { className: 'linha' }, xp, botao('Conceder XP', () => rpc('conceder_xp', { p_id: id, p_xp: Number(xp.value) }))),
          h('div', { className: 'linha' }, fruta, botao('Definir fruta', async () => {
            const troca = p.fruta_id && fruta.value && fruta.value !== p.fruta_id;
            if (troca && !confirm('O personagem já tem uma fruta. Substituir por regra especial do mestre?')) return;
            await rpc('definir_fruta', { p_id: id, p_fruta: fruta.value || null, p_substituir: Boolean(troca) });
          })),
          h('div', { className: 'linha' }, haki, nivelHaki, h('label', { className: 'marcar' }, forcar, 'Ignorar requisito de nível'),
            botao('Definir Haki', () => rpc('definir_haki', { p_id: id, p_haki: haki.value, p_nivel: Number(nivelHaki.value), p_forcar: forcar.checked }))),
          h('div', { className: 'linha' }, equip, botao('Conceder equipamento', async () => {
            const e = cat.equipamentos.find((x) => x.id === equip.value);
            await exec(db.from('itens').insert({ personagem_id: id, nome: e.nome, equipamento_id: e.id, descricao: e.efeitos })); atualizar();
          })),
          h('div', { className: 'linha' }, per, g, botao('Treinar', () => rpc('definir_proficiencia', { p_id: id, p_pericia: per.value, p_grau: Number(g.value) }))),
          h('div', { className: 'linha' }, cond, botao('Aplicar condição', () => rpc('definir_condicao', { p_cond: cond.value, p_ativa: true, p_personagem: id })),
            botao('Remover condição', () => rpc('definir_condicao', { p_cond: cond.value, p_ativa: false, p_personagem: id }))),
          botao('Descanso completo', () => rpc('descansar', { p_id: id }))];
      });
    },
  };
}
