// Ficha no sistema D10: criação, números derivados, perícias, habilidades, evolução e ações do mestre.
// Os cálculos vêm do banco; aqui só há apresentação e chamadas às funções.
import { db, exec } from '../core/supabase.js';
import { h, botao, quando } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { balao } from '../core/balao.js';
import { textoPericia, derivados, conta, sinal } from './explicar.js';
import { criacao } from './criacao.js';
import { painelDado } from './dado.js';
import { trilha } from './trilha.js';
import { avisarSubida } from './subida.js';
import { destaques } from './destaque.js';
import { ATRIBUTOS, XP_NIVEL, modificador } from '../regras/regras.js';

export const NOME_ATRIBUTO = Object.fromEntries(ATRIBUTOS);
const ORIGEM = { classe: 'Classe', especializacao: 'Especialização', raca: 'Raça', tecnica: 'Técnicas especiais', fruta: 'Akuma no Mi', haki: 'Haki', talento: 'Talentos' };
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
  const nomes = ['classes', 'racas', 'pericias', 'frutas', 'haki_tipos', 'condicoes', 'equipamentos', 'habilidades', 'premios_nivel'];
  const consulta = (n) => (n === 'habilidades' ? db.from(n).select('*').order('nivel').order('id') : db.from(n).select('*').order('id'));
  const dados = await Promise.all(nomes.map((n) => exec(consulta(n))));
  return Object.fromEntries(nomes.map((n, i) => [n, dados[i]]));
}

export function sistema(id, ehMestre) {
  const montar = criacao(), aviso = h('p', { className: 'suave' }), topo = h('div', {}, aviso, montar.el), recursos = bloco(), pericias = bloco(), habilidades = bloco(),
    progresso = bloco(), condicoes = bloco(), extrato = bloco(), mestre = bloco();
  const dado = painelDado(id, () => pericias.el);
  const destaque = destaques();

  return {
    topo, destaque, recursos: recursos.el, habilidades: habilidades.el, progresso: progresso.el,
    condicoes: condicoes.el, extrato: extrato.el, mestre: mestre.el,
    pericias: h('div', {}, h('p', { className: 'suave' }, 'Passe o mouse no ? para ver a conta. Clique no nome para rolar o D10.'), pericias.el),
    async renderizar(p, cat, itens) {
      const d10 = p.sistema === 'd10';
      const virgem = p.sistema === 'livre' && p.nivel === 1 && p.xp === 0 && ATRIBUTOS.every(([k]) => p[k] === 10);
      montar.el.hidden = !ehMestre && !virgem;
      aviso.textContent = !ehMestre && !virgem && p.sistema === 'livre' ? 'Ficha em modo livre. Peça ao mestre para montá-la no sistema D10.' : '';
      aviso.hidden = !aviso.textContent;
      if (!montar.el.hidden) montar.atualizar({ p, cat, itens, confirmar: (escolhas) => rpc('montar_personagem', { p_id: id, ...escolhas }) });
      const [profs, habs, hakis, pend, trans, tecs, usos, esquiva, reforco, doSet] = await Promise.all([
        exec(db.from('proficiencias').select('*').eq('personagem_id', id)),
        d10 ? exec(db.rpc('habilidades_de', { p_id: id })) : [],
        exec(db.from('haki_personagem').select('*').eq('personagem_id', id)),
        d10 ? exec(db.rpc('pendencias', { p_id: id })) : null,
        exec(db.from('transacoes').select('*').eq('personagem_id', id).order('id', { ascending: false }).limit(10)),
        exec(db.from('tecnicas_nivel').select('*').eq('personagem_id', id)),
        exec(db.from('usos_habilidade').select('*').eq('personagem_id', id)).catch(() => []),
        exec(db.from('esquiva_mestre').select('personagem_id').eq('personagem_id', id)),
        ehMestre ? exec(db.from('bonus_mestre').select('id').eq('personagem_id', id).eq('motivo', 'reforco_mestre')) : [],
        ehMestre ? exec(db.from('itens').select('equipamento_id').eq('personagem_id', id)) : [],
      ]);
      const faixa = Math.max(0, ...doSet.map((i) => cat.equipamentos.find((e) => e.id === i.equipamento_id)?.set_faixa ?? 0));
      const funcaoClasse = cat.classes.find((c) => c.id === p.classe_id)?.funcao;
      const kit = funcaoClasse === 'tanque' ? 'do Marinheiro'
        : { espadachim: 'do Espadachim', atirador: 'do Atirador', medico: 'da Médica' }[p.classe_id];
      const grau = new Map(profs.map((x) => [x.pericia_id, x.grau]));
      await destaque.atualizar(p, cat, itens, hakis, habs);
      if (d10) await avisarSubida(p, cat, pend, progresso.el);

      const funcao = { tanque: 'Tanque', dps: 'DPS', suporte: 'Suporte' }[cat.classes.find((c) => c.id === p.classe_id)?.funcao];
      recursos.desenhar([d10, p.vigor_atual, p.vigor_max, p.iniciativa_bonus, funcao, p.capitao], () => d10 && [
        h('p', { className: 'suave' }, [funcao && `Função: ${funcao}`, p.capitao && '★ Capitão do bando'].filter(Boolean).join(' · ')),
        h('div', { className: 'numeros' },
          h('div', { className: 'q-vigor' }, h('span', {}, 'Vigor'), h('strong', { className: 'vigor' }, `${p.vigor_atual}/${p.vigor_max}`)),
          h('div', { className: 'q-iniciativa' }, h('span', {}, 'Iniciativa'), h('strong', {}, sinal(p.iniciativa_bonus)))),
        h('div', { className: 'barra vigor-barra' }, h('i', { style: `width:${p.vigor_max > 0 ? Math.max(0, Math.min(100, (100 * p.vigor_atual) / p.vigor_max)) : 0}%` }))]);
      // Os balões são religados a cada leitura para refletir item equipado ou passiva nova.
      if (d10) {
        const d = derivados(p, cat, itens);
        const ligar = (seletor, nome, resumo, chave) => {
          const q = recursos.el.querySelector(seletor);
          if (q) balao(q, nome, () => ({ titulo: nome, blocos: [[null, resumo], ['De onde vem', conta(d[chave].partes)]] }));
        };
        ligar('.q-vigor', 'Vigor', 'Sua energia: cada habilidade gasta um tanto.', 'vigor_max');
        ligar('.q-iniciativa', 'Iniciativa', 'Define a ordem dos turnos: D10 + este número.', 'iniciativa_bonus');
      }

      pericias.desenhar([d10, profs, ATRIBUTOS.map(([k]) => p[k]), cat.pericias, p.efeitos], () => (d10
        ? [...new Set(cat.pericias.map((s) => s.grupo))].map((grupo) => h('div', {}, h('h3', {}, grupo),
          cat.pericias.filter((s) => s.grupo === grupo).map((s) => {
            const g = grau.get(s.id) || 0;
            const linha = h('div', { className: 'com-dica' }, botao(`${s.nome} ${sinal(modificador(p[s.atributo]) + g)}${g === 4 ? ' ★★' : g === 2 ? ' ★' : ''}`,
              () => dado.rolar(s.id, s.nome), { className: g ? 'pericia treinada' : 'pericia' }));
            balao(linha, s.nome, textoPericia(s, p, g));
            return linha;
          }))).concat(h('h3', {}, 'Testes de atributo'), ...ATRIBUTOS.map(([k, n]) =>
          botao(`${n} ${sinal(modificador(p[k]))}`, () => dado.rolar(k, n), { className: 'pericia' })))
        : h('p', { className: 'suave' }, 'Disponível depois de montar o personagem.')));

      habilidades.desenhar([habs, p.fruta_id, cat.frutas, tecs, usos, p.nivel], () => {
        const pontos = p.nivel - 1 - tecs.reduce((s, t) => s + (t.pago ?? (t.nivel === 2 ? 1 : 3)), 0);
        const melhorar = (x) => {
          if (!d10 || ['passivo', 'narrativo'].includes(x.efeito.tipo)) return null;
          const n = (tecs.find((t) => t.habilidade_id === x.id)?.nivel ?? 1) + 1;
          if (n > 3 || p.nivel < (n === 2 ? 4 : 7) || pontos < n - 1) return null;
          return botao(`Melhorar para ${n === 2 ? 'II' : 'III'} (${n - 1} pt)`, () => rpc('melhorar_habilidade', { p_id: id, p_hab: x.id }));
        };
        // Evolução pelo uso: II com 8 usos (nível 4), III com 20 (nível 7).
        const evolucao = (x) => {
          if (!d10 || ['passivo', 'narrativo'].includes(x.efeito.tipo)) return null;
          const n = (tecs.find((t) => t.habilidade_id === x.id)?.nivel ?? 1) + 1;
          if (n > 3) return h('div', { className: 'suave' }, 'Evolução completa (III).');
          const meta = n === 2 ? 8 : 20, minimo = n === 2 ? 4 : 7;
          const feitos = usos.find((u) => u.habilidade_id === x.id)?.usos ?? 0;
          return h('div', { className: 'suave' }, `Evolução pelo uso: ${Math.min(feitos, meta)}/${meta} para ${n === 2 ? 'II' : 'III'}${p.nivel < minimo ? ` (exige nível ${minimo})` : ''}`);
        };
        const fruta = cat.frutas.find((f) => f.id === p.fruta_id);
        return [h('p', {}, `Pontos de técnica: ${pontos}`), ...Object.entries(ORIGEM).map(([origem, titulo]) => {
          const l = habs.filter((x) => x.origem === origem);
          if (!l.length) return null;
          return h('div', {}, h('h3', {}, origem === 'fruta' && fruta ? `${titulo}: ${fruta.nome} (${fruta.categoria})` : titulo),
            origem === 'fruta' && fruta ? h('p', { className: 'suave' }, `${fruta.descricao} ${fruta.limitacoes}`) : null,
            l.map((x) => h('div', { className: 'cartao' }, h('strong', {}, x.nome),
              h('span', { className: 'suave' }, ` nível ${x.nivel}${x.vigor ? ` · ${x.vigor} de Vigor` : ''}${x.efeito.tipo === 'passivo' ? ' · passiva' : ''}`),
              h('div', {}, x.descricao),
              h('div', { className: 'suave' }, `Vem de: ${titulo}, ${origem === 'haki' ? 'domínio' : 'nível'} ${x.nivel}`), evolucao(x), melhorar(x))));
        })];
      });

      progresso.desenhar([d10, p.nivel, p.xp, pend, profs, p.classe_id, p.raca_id, p.fruta_id, ATRIBUTOS.map(([k]) => p[k])], () => {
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
          escolha('expertise', 'Tornar-se especialista', cat.pericias.filter((s) => grau.get(s.id) === 2).map((s) => [s.id, s.nome])), trilha(p, cat)];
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

      mestre.desenhar(ehMestre ? [d10, p.nivel, p.fruta_id, cat.frutas, cat.equipamentos.length, profs, hakis, esquiva.length, p.capitao, reforco.length, p.classe_id, faixa, kit] : [], () => {
        if (!ehMestre) return null;
        if (!d10) return h('p', { className: 'suave' }, 'Monte o personagem no sistema D10 para usar estas ações.');
        const xp = h('input', { type: 'number', value: 50, 'aria-label': 'XP a conceder' });
        const fruta = selecao('Akuma no Mi', [['', 'Nenhuma'], ...cat.frutas.map((f) => [f.id, f.nome])], p.fruta_id ?? '');
        const haki = selecao('Haki a ensinar', cat.haki_tipos.map((t) => [t.id, t.nome]));
        const nivelHaki = selecao('Domínio', [[0, 'Remover'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], 1);
        const forcar = h('input', { type: 'checkbox' });
        const equip = selecao('Equipamento do catálogo', cat.equipamentos.filter((e) => e.id !== 'desarmado').map((e) => [e.id, `${e.nome} (${e.raridade})`]));
        const per = selecao('Perícia', cat.pericias.map((s) => [s.id, s.nome]));
        const g = selecao('Grau', [[0, 'Sem treino'], [2, 'Treinado'], [4, 'Especialista']], 2);
        const cond = selecao('Condição', cat.condicoes.map((c) => [c.id, c.nome]));
        return [
          h('div', { className: 'linha' }, xp, botao('Conceder XP', () => rpc('conceder_xp', { p_id: id, p_xp: Number(xp.value) }))),
          h('div', { className: 'linha' }, botao('Tirar 1 nível', async () => {
            if (p.nivel <= 1) return;
            if (confirm(`Voltar para o nível ${p.nivel - 1}? As escolhas dos níveis perdidos serão desfeitas.`)) await rpc('definir_nivel', { p_id: id, p_nivel: p.nivel - 1 });
          })),
          h('div', { className: 'linha' }, fruta, botao('Definir fruta', async () => {
            const troca = p.fruta_id && fruta.value && fruta.value !== p.fruta_id;
            if (troca && !confirm('O personagem já tem uma fruta. Substituir por regra especial do mestre?')) return;
            const dados = { p_id: id, p_fruta: fruta.value || null, p_substituir: Boolean(troca) };
            const repetida = await exec(db.from('personagens').select('nome').eq('fruta_id', fruta.value).neq('id', id).limit(1));
            if (repetida.length && fruta.value !== p.fruta_id) {
              if (!confirm(`${repetida[0].nome} já tem essa fruta. Dar a mesma fruta a este personagem também?`)) return;
              dados.p_repetir = true;
            }
            await rpc('definir_fruta', dados);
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
          botao('Descanso completo', () => rpc('descansar', { p_id: id })),
          h('div', { className: 'linha' }, h('span', {}, `Capitão do bando: ${p.capitao ? 'sim' : 'não'}`),
            botao(p.capitao ? 'Tirar o cargo' : 'Nomear capitão', () => rpc('definir_capitao', { p_id: id, p_sim: !p.capitao }))),
          p.classe_id === 'atirador' && h('div', { className: 'linha' }, h('span', {}, `Reforço de mestre (+2 dano, +1 ataque, +8 PV): ${reforco.length ? 'ativo' : 'desligado'}`),
            botao(reforco.length ? 'Desligar reforço' : 'Ligar reforço', () => rpc('definir_reforco', { p_id: id, p_sim: !reforco.length }), { disabled: !reforco.length && faixa >= 3 })),
          kit && h('div', { className: 'linha' }, h('span', {}, `Set ${kit}: ${faixa ? ['Comum', 'Incomum', 'Raro', 'Lendário'][faixa - 1] : 'não entregue'}`),
            !faixa ? botao('Entregar set', () => rpc('entregar_set', { p_id: id }))
              : faixa < 4 && botao(`Liberar faixa (nível ${faixa * 5})`, () => rpc('liberar_faixa', { p_id: id }), { disabled: p.nivel < faixa * 5 })),
          faixa > 0 && h('div', { className: 'linha' }, h('span', {}, '2ª arma ou acessório, na faixa atual'),
            botao('Sortear item', async () => {
              const { data, error } = await db.rpc('sortear_item', { p_id: id });
              if (error) throw new Error(error.message);
              alert(`Caiu: ${data}`); atualizar();
            }, { disabled: p.nivel < 2 })),
          h('div', { className: 'linha' }, h('span', {}, `Esquiva do mestre (80% + Intervir): ${esquiva.length ? 'ativa' : 'desligada'}`),
            botao(esquiva.length ? 'Desligar' : 'Ativar', () => rpc('definir_esquiva', { p_personagem: id, p_ativa: !esquiva.length })))];
      });
      if (!d10) return [];
      const livres = p.nivel - 1 - tecs.reduce((s2, t) => s2 + (t.pago ?? (t.nivel === 2 ? 1 : 3)), 0);
      const NOMES = { pericia: 'Nova perícia treinada', atributo: '+1 em atributo', especializacao: 'Especialização de classe', expertise: 'Tornar-se especialista' };
      const melhoravel = p.nivel >= 4 && habs.some((x) => !['passivo', 'narrativo'].includes(x.efeito.tipo)
        && (() => { const n = (tecs.find((t) => t.habilidade_id === x.id)?.nivel ?? 1) + 1; return n <= 3 && livres >= n - 1 && p.nivel >= (n === 2 ? 4 : 7); })());
      return [...Object.entries(NOMES).filter(([k2]) => pend[k2] > 0).map(([k2, n]) => ({ texto: `${n} (${pend[k2]})`, aba: 'Evolução' })),
        ...(melhoravel ? [{ texto: `Melhorar golpe (${livres} pt)`, aba: 'Golpes' }] : [])];
    },
  };
}
