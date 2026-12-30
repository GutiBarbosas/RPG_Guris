// Turnos e ações D10. Quem sorteia e calcula é o banco (rolar_iniciativa, agir, proximo_turno).
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { selecao } from '../personagens/sistema.js';

const ACOES = [['atacar', 'Ataque básico'], ['habilidade', 'Habilidade / técnica / Haki'], ['defender', 'Defender'], ['esquivar', 'Esquivar'], ['item', 'Usar item']];
const rpc = async (nome, args) => { const r = await exec(db.rpc(nome, args)); atualizar(); return r; };

export function painelTurno(ehMestre) {
  const el = h('div', { className: 'turno' });
  const resultado = h('p', { role: 'status', className: 'resultado' });
  const corpo = h('div');
  el.append(corpo, resultado);
  let assinatura = '';

  return {
    el,
    async renderizar(combate, participantes) {
      const ator = participantes.find((p) => p.id === combate.vez);
      let meu = false, habs = [], itens = [];
      if (ator) {
        // RLS: o jogador só enxerga a própria ficha, então isto responde "é a minha vez?".
        const ficha = ator.personagem_id ? await exec(db.from('personagens').select('id,sistema').eq('id', ator.personagem_id).maybeSingle()) : null;
        meu = ehMestre || Boolean(ficha);
        if (meu && ficha?.sistema === 'd10') {
          [habs, itens] = await Promise.all([
            exec(db.rpc('habilidades_de', { p_id: ficha.id })),
            exec(db.from('itens').select('id,nome,quantidade,equipado,equipamento_id,equipamentos(espaco)').eq('personagem_id', ficha.id).gt('quantidade', 0)),
          ]);
        }
      }
      const usaveis = habs.filter((x) => !['passivo', 'narrativo'].includes(x.efeito.tipo));
      const consumiveis = itens.filter((i) => i.equipamentos?.espaco === 'consumivel');
      const armas = itens.filter((i) => i.equipado && i.equipamentos?.espaco === 'arma');
      const nova = JSON.stringify([armas, combate.vez, combate.rodada, combate.agiu, meu, usaveis.map((x) => x.id), consumiveis,
        participantes.map((p) => [p.id, p.nome])]);
      if (nova === assinatura) return;
      assinatura = nova;

      const partes = [];
      if (ehMestre) partes.push(botao(combate.rodada ? 'Rolar nova iniciativa' : 'Rolar iniciativa (D10)', () => rpc('rolar_iniciativa', { p_combate: combate.id })));
      if (ator) partes.push(h('h3', {}, `Rodada ${combate.rodada} · vez de ${ator.nome}`));
      if (ator && meu) {
        const acao = selecao('Ação', ACOES.filter(([v]) => ator.tipo === 'personagem' || !['habilidade', 'item'].includes(v)));
        const alvo = selecao('Alvo', participantes.map((p) => [p.id, p.id === ator.id ? `${p.nome} (si mesmo)` : p.nome]),
          participantes.find((p) => p.tipo !== ator.tipo)?.id);
        const hab = selecao('Habilidade', usaveis.map((x) => [x.id, `${x.nome}${x.vigor ? ` (${x.vigor} Vigor)` : ''}`]));
        const item = selecao('Item', consumiveis.map((i) => [i.id, `${i.nome} ×${i.quantidade}`]));
        const arma = selecao('Arma', armas.map((i) => [i.id, i.nome]));
        const inimigo = participantes.find((p) => p.tipo !== ator.tipo)?.id;
        const mirar = () => {
          const fx = usaveis.find((x) => x.id === hab.value)?.efeito;
          const amigo = acao.value === 'item' || (acao.value === 'habilidade' && (fx?.tipo === 'cura' || ['si', 'aliado'].includes(fx?.alvo)));
          alvo.value = amigo ? ator.id : inimigo ?? ator.id;
        };
        const mostrar = () => {
          arma.hidden = !['atacar', 'habilidade'].includes(acao.value) || armas.length < 2;
          alvo.hidden = !['atacar', 'habilidade', 'item'].includes(acao.value);
          hab.hidden = acao.value !== 'habilidade'; item.hidden = acao.value !== 'item';
        };
        for (const s of [acao, hab]) s.addEventListener('change', () => { mostrar(); mirar(); });
        mostrar(); mirar();
        if (combate.agiu) partes.push(h('p', { className: 'suave' }, 'Ação usada. Só um bônus próprio ainda pode ser ativado.'));
        partes.push(h('div', { className: 'linha' }, acao, hab, item, arma, alvo,
          botao('Agir', async () => {
            resultado.textContent = await rpc('agir', { p_ator: ator.id, p_acao: acao.value, p_alvo: alvo.hidden ? null : alvo.value,
              p_habilidade: acao.value === 'habilidade' ? hab.value || null : null, p_item: acao.value === 'item' ? item.value || null : arma.value || null });
          })));
        partes.push(botao('Encerrar turno', async () => { resultado.textContent = ''; await rpc('proximo_turno', { p_combate: combate.id }); }));
      }
      corpo.replaceChildren(...partes);
    },
  };
}
