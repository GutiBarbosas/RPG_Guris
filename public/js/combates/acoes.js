// Turnos, menu de ações e reação. Quem sorteia e calcula é o banco (rolar_iniciativa, agir, reagir).
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { selecao } from '../personagens/sistema.js';

const rpc = async (nome, args) => { const r = await exec(db.rpc(nome, args)); atualizar(); return r; };
const minhaFicha = (p) => (p?.personagem_id ? exec(db.from('personagens').select('id,sistema').eq('id', p.personagem_id).maybeSingle()) : null);

import { painelPoderes } from './poderes.js';

export function painelTurno(ehMestre) {
  const poderes = painelPoderes();
  const el = h('div', { className: 'turno' });
  const resultado = h('p', { role: 'status', className: 'resultado janela' });
  const corpo = h('div');
  el.append(corpo, poderes.el, resultado);
  let assinatura = '';

  return {
    el,
    async renderizar(combate, participantes) {
      await poderes.renderizar(combate, participantes);
      const ator = participantes.find((p) => p.id === combate.vez);
      const pend = combate.pendente;
      const contra = pend?.tipo === 'contra';
      // No contra-ataque quem decide é o atacante dele; na reação, o alvo.
      const alvoPendente = pend && participantes.find((p) => p.id === (contra ? pend.ator : pend.alvo));
      let heroi = null;
      if (pend && !contra) {
        const marcados = (await exec(db.from('esquiva_mestre').select('personagem_id'))).map((x) => x.personagem_id);
        const guardas = (await exec(db.from('vantagens_ficha').select('personagem_id,aprovadas'))).filter((x) => x.aprovadas.includes('guarda_costas')).map((x) => x.personagem_id);
        heroi = participantes.find((p) => (marcados.includes(p.personagem_id) || (guardas.includes(p.personagem_id) && !combate.usos?.[`v:${p.id}:guarda_costas`])) && p.vida_atual > 0 && p.id !== pend.alvo && p.id !== pend.ator);
        if (heroi && !ehMestre && !(await minhaFicha(heroi))) heroi = null;
      }
      // RLS: o jogador só enxerga a própria ficha, então isto responde "é a minha vez?".
      const ficha = await minhaFicha(ator);
      const meu = Boolean(ator) && (ehMestre || Boolean(ficha));
      const reajo = Boolean(alvoPendente) && (ehMestre || Boolean(await minhaFicha(alvoPendente)));
      let habs = [], itens = [];
      if (meu && ficha?.sistema === 'd10') {
        [habs, itens] = await Promise.all([
          exec(db.rpc('habilidades_de', { p_id: ficha.id })),
          exec(db.from('itens').select('id,nome,quantidade,equipado,equipamento_id,equipamentos(espaco)').eq('personagem_id', ficha.id).gt('quantidade', 0)),
        ]);
      }
      const usaveis = habs.filter((x) => !['passivo', 'narrativo'].includes(x.efeito.tipo));
      const consumiveis = itens.filter((i) => i.equipamentos?.espaco === 'consumivel');
      const armas = itens.filter((i) => i.equipado && i.equipamentos?.espaco === 'arma');
      const nova = JSON.stringify([heroi?.id, armas, combate.vez, combate.rodada, combate.agiu, pend, meu, reajo, usaveis.map((x) => x.id), consumiveis,
        participantes.map((p) => [p.id, p.nome, p.vida_atual > 0])]);
      if (nova === assinatura) return;
      assinatura = nova;

      const partes = [];
      if (ehMestre) {
        const quem = selecao('Quem ataca', participantes.filter((p) => p.vida_atual > 0).map((p) => [p.id, p.nome]), combate.vez);
        partes.push(h('div', { className: 'linha' }, quem,
          botao('Passar a vez para ele', () => rpc('escolher_vez', { p_combate: combate.id, p_ator: quem.value })),
          botao(combate.rodada ? 'Rolar nova iniciativa' : 'Rolar iniciativa (D10)', () => rpc('rolar_iniciativa', { p_combate: combate.id }))));
      }
      if (ehMestre) partes.push(botao('↩ Desfazer última jogada', async () => {
        if (!confirm('Desfazer a última jogada? Vida, vigor, itens e turno voltam ao que eram.')) return;
        resultado.textContent = await rpc('desfazer_jogada', { p_combate: combate.id });
      }));
      if (ator) partes.push(h('h3', {}, `Rodada ${combate.rodada} · vez de ${ator.nome}`));

      if (pend) {
        const chamar = (nome, args) => async () => { resultado.textContent = await rpc(nome, { p_combate: combate.id, ...args }) || ''; };
        const opcoes = contra
          ? [botao('Contra-atacar', chamar('contra_atacar', { p_sim: true })),
            botao('Deixar passar', chamar('contra_atacar', { p_sim: false }))]
          : [botao('Defender · −3 de dano (8+ no dado: −5)', chamar('reagir', { p_reacao: 'defender' })),
            botao('Desviar · +2 no dado (8+: contra-ataque)', chamar('reagir', { p_reacao: 'esquivar' }))];
        partes.push(h('div', { className: 'janela' }, h('p', {}, `${pend.texto}!`),
          reajo ? h('div', { className: 'comandos' }, ...opcoes)
            : h('p', { className: 'suave' }, `Aguardando ${alvoPendente?.nome ?? 'alvo'}…`),
          heroi ? h('div', { className: 'comandos' }, botao(`Intervir · ${heroi.nome} entra na frente`, chamar('intervir', {}))) : null,
          ehMestre ? botao(contra ? 'Cancelar contra-ataque' : 'Cancelar ataque', () => rpc('cancelar_reacao', { p_combate: combate.id }), { className: 'perigo' }) : null));
      } else if (ator && meu) {
        const alvo = selecao('Alvo', participantes.map((p) => [p.id, p.id === ator.id ? `${p.nome} (si mesmo)` : p.nome]),
          participantes.find((p) => p.tipo !== ator.tipo && p.vida_atual > 0)?.id);
        const arma = selecao('Arma', armas.map((i) => [i.id, i.nome]));
        arma.hidden = armas.length < 2;
        const menu = h('div', { className: 'comandos' }), sub = h('div', { className: 'comandos' });
        const agir = async (p_acao, extra = {}, proprio = false) => {
          resultado.textContent = await rpc('agir', { p_ator: ator.id, p_acao, p_alvo: proprio ? ator.id : alvo.value,
            p_habilidade: null, p_item: arma.value || null, ...extra });
        };
        const abrir = (lista, vazio) => () => sub.replaceChildren(...(lista.length ? lista : [h('p', { className: 'suave' }, vazio)]));
        menu.append(botao('Atacar', () => agir('atacar')));
        if (ator.tipo === 'personagem') {
          menu.append(
            botao('Habilidade', abrir(usaveis.map((x) => botao(`${x.nome}${x.vigor ? ` · ${x.vigor} de Vigor` : ''}`,
              () => agir('habilidade', { p_habilidade: x.id }, x.efeito.alvo === 'si'), { title: x.descricao })), 'Nenhuma habilidade.')),
            botao('Item', abrir(consumiveis.map((i) => botao(`${i.nome} ×${i.quantidade}`, () => agir('item', { p_item: i.id }))), 'Nenhum item.')));
        }
        if (combate.agiu) partes.push(h('p', { className: 'suave' }, 'Ação usada. Só um bônus próprio ainda pode ser ativado.'));
        partes.push(h('div', { className: 'janela' }, h('div', { className: 'linha' }, alvo, arma), menu, sub,
          botao('Encerrar turno', async () => { resultado.textContent = ''; await rpc('proximo_turno', { p_combate: combate.id }); })));
      }
      corpo.replaceChildren(...partes);
    },
  };
}
