// Menu da batalha e reação, dentro da tela. Quem sorteia e calcula é o banco.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { painelPoderes } from './poderes.js';

const rpc = async (nome, args) => { const r = await exec(db.rpc(nome, args)); atualizar(); return r; };
const minhaFicha = (p) => (p?.personagem_id ? exec(db.from('personagens').select('id,sistema').eq('id', p.personagem_id).maybeSingle()) : null);
const GOLPES = { forte: 'Golpe pesado', queimar: 'Golpe em chamas', sangrar: 'Corte profundo',
  envenenar: 'Toque venenoso', atordoar: 'Pancada atordoante', area: 'Ataque em área' };

export function painelTurno(ehMestre, marcado, aoMirar) {
  const poderes = painelPoderes();
  const menu = h('div', { className: 'janela-ff menu', hidden: true });
  const sub = h('div', { className: 'janela-ff sub', hidden: true });
  const trunfos = h('div', { className: 'janela-ff sub', hidden: true }, poderes.el);
  const aviso = h('div', { className: 'janela-ff reacao', hidden: true });
  let assinatura = '', aberto = null, temTrunfos = null;
  let mira = null; // recalcula o alvo quando alguém é marcado

  function fechar() {
    sub.hidden = trunfos.hidden = true; aberto = null;
    menu.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
  }
  // Item de menu que abre uma lista ao lado; tocar de novo fecha.
  const abre = (rotulo, caixa, encher) => {
    const b = h('button', { type: 'button', onclick: () => {
      const era = aberto === rotulo;
      fechar();
      if (era) return;
      aberto = rotulo; b.classList.add('on'); encher?.(); caixa.hidden = false;
    } }, rotulo);
    return b;
  };

  return {
    partes: [menu, sub, trunfos, aviso],
    mirar: () => mira?.(),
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
        const protetores = await exec(db.rpc('protetores', { p_combate: combate.id })).catch(() => []);
        heroi = participantes.find((p) => (protetores.includes(p.id) || marcados.includes(p.personagem_id) || (guardas.includes(p.personagem_id) && !combate.usos?.[`v:${p.id}:guarda_costas`])) && p.vida_atual > 0 && p.id !== pend.alvo && p.id !== pend.ator);
        if (heroi && !ehMestre && !(await minhaFicha(heroi))) heroi = null;
      }
      // RLS: o jogador só enxerga a própria ficha, então isto responde "é a minha vez?".
      const ficha = await minhaFicha(ator);
      const meu = Boolean(ator) && (ehMestre || Boolean(ficha));
      const reajo = Boolean(alvoPendente) && (ehMestre || Boolean(await minhaFicha(alvoPendente)));
      let habs = [], itens = [], golpes = [];
      if (meu && ficha?.sistema === 'd10') {
        [habs, itens] = await Promise.all([
          exec(db.rpc('habilidades_de', { p_id: ficha.id })),
          exec(db.from('itens').select('id,nome,quantidade,equipado,equipamento_id,equipamentos(espaco,dano,bonus,sorteio)').eq('personagem_id', ficha.id).gt('quantidade', 0)),
        ]);
      }
      if (meu && ehMestre && ator.monstro_id) {
        golpes = (await exec(db.from('monstros').select('golpes').eq('id', ator.monstro_id).maybeSingle()))?.golpes ?? [];
      }
      const usaveis = habs.filter((x) => !['passivo', 'narrativo'].includes(x.efeito.tipo));
      const consumiveis = itens.filter((i) => i.equipamentos?.espaco === 'consumivel');
      const forca = (i) => i.equipamentos.dano + (i.equipamentos.bonus?.dano ?? 0) - (i.equipamentos.sorteio ? 100 : 0);
      const armas = itens.filter((i) => i.equipado && i.equipamentos?.espaco === 'arma').sort((a, b) => forca(b) - forca(a));
      temTrunfos = poderes.el.childElementCount > 0;
      const nova = JSON.stringify([combate.id, heroi?.id, armas, combate.vez, combate.rodada, combate.agiu, pend, meu, reajo, temTrunfos,
        golpes, ator?.capitao, combate.usos?.ordem_capitao, usaveis.map((x) => x.id), consumiveis, participantes.map((p) => [p.id, p.nome, p.vida_atual > 0])]);
      if (nova === assinatura) { mira?.(); return; }
      assinatura = nova;
      fechar();

      // ----- reação -----
      aviso.hidden = !pend;
      if (pend) {
        const chamar = (nome, args) => () => rpc(nome, { p_combate: combate.id, ...args });
        const opcoes = contra
          ? [botao('Contra-atacar', chamar('contra_atacar', { p_sim: true })),
            botao('Deixar passar', chamar('contra_atacar', { p_sim: false }))]
          : [botao([h('strong', {}, 'Defender'), h('small', {}, '−3 de dano (8+: −5) · +2 Vigor 1x/rodada')], chamar('reagir', { p_reacao: 'defender' })),
            botao([h('strong', {}, 'Desviar'), h('small', {}, '+2 no dado · 8+: contra-ataque')], chamar('reagir', { p_reacao: 'esquivar' }))];
        aviso.replaceChildren(h('p', {}, `${pend.texto}!`),
          ...(reajo ? [h('h4', {}, `${alvoPendente.nome}, o que faz?`), h('div', { className: 'escolhas' }, opcoes)]
            : [h('p', {}, `Aguardando ${alvoPendente?.nome ?? 'o alvo'}…`)]),
          ...(heroi ? [botao(`Intervir · ${heroi.nome} entra na frente`, chamar('intervir', {}))] : []),
          ...(ehMestre ? [botao(contra ? 'Cancelar contra-ataque' : 'Cancelar ataque', () => rpc('cancelar_reacao', { p_combate: combate.id }), { className: 'perigo' })] : []));
      }

      // ----- menu -----
      const opcoes = [];
      mira = null;
      aoMirar(null);
      if (ator && meu && !pend) {
        let arma = armas[0]?.id ?? null;
        // Alvo: o lutador marcado; sem marca (ou marcado no próprio lado), o primeiro adversário de pé.
        const alvo = (aliado = false) => {
          const m = participantes.find((p) => p.id === marcado());
          if (m && (aliado || m.tipo !== ator.tipo)) return m.id;
          return aliado ? ator.id : participantes.find((p) => p.tipo !== ator.tipo && p.vida_atual > 0)?.id;
        };
        const dica = h('small', { className: 'mira' });
        mira = () => {
          const t = participantes.find((p) => p.id === alvo());
          dica.textContent = t ? `Alvo: ${t.nome}` : 'Sem alvo';
          aoMirar(t?.id ?? null);
        };
        opcoes.push(dica);
        const agir = async (p_acao, extra = {}) => {
          fechar();
          await rpc('agir', { p_ator: ator.id, p_acao, p_alvo: alvo(), p_habilidade: null, p_item: arma, ...extra });
        };
        const monstro = async (p_golpe) => {
          fechar();
          await rpc('atacar_com_monstro', { p_ator: ator.id, p_alvo: alvo(), p_golpe });
        };
        const listar = (lista, vazio) => () => sub.replaceChildren(...(lista.length ? lista : [h('p', {}, vazio)]));
        const habilidade = (x) => botao(`${x.nome}${x.vigor ? ` · ${x.vigor} de Vigor` : ''}`,
          () => agir('habilidade', { p_habilidade: x.id, ...(x.efeito.alvo === 'si' ? { p_alvo: ator.id } : {}) }), { title: x.descricao });

        if (ator.tipo !== 'personagem') {
          opcoes.push(botao('Atacar', () => monstro(null)));
          if (golpes.length) opcoes.push(abre('Golpes', sub, listar(golpes.map((g) => botao(GOLPES[g] ?? g, () => monstro(g))), '')));
        } else {
          opcoes.push(botao('Atacar', () => agir('atacar')));
          if (ator.capitao && ator.vida_atual > 0 && !combate.usos?.ordem_capitao) {
            opcoes.push(botao('Ordem do Capitão', async () => { fechar(); await rpc('ordem_capitao', { p_combate: combate.id }); }));
          }
          if (armas.length > 1) {
            const troca = h('button', { type: 'button', onclick: () => {
              const i = (armas.findIndex((a) => a.id === arma) + 1) % armas.length;
              arma = armas[i].id; troca.textContent = 'Arma: ' + armas[i].nome;
            } }, 'Arma: ' + armas[0].nome);
            troca.className = 'arma';
            opcoes.push(troca);
          }
          // Haki fica dentro de Habilidade, numa parte separada.
          const comuns = usaveis.filter((x) => x.origem !== 'haki'), haki = usaveis.filter((x) => x.origem === 'haki');
          opcoes.push(
            abre('Habilidade', sub, listar([...comuns.map(habilidade),
              h('strong', {}, 'Haki'), ...(haki.length ? haki.map(habilidade) : [h('p', {}, 'Sem Haki para usar.')])], '')),
            abre('Item', sub, listar(consumiveis.map((i) => botao(`${i.nome} ×${i.quantidade}`, () => agir('item', { p_item: i.id, p_alvo: alvo(true) }))), 'Nenhum item.')));
        }
      }
      if (temTrunfos) opcoes.push(abre('Trunfos', trunfos));
      if (ator && meu && !pend) opcoes.push(botao('Encerrar turno', () => rpc('proximo_turno', { p_combate: combate.id })));
      menu.hidden = !opcoes.length;
      // Numera os atalhos de teclado (o menu de troca de arma fica fora).
      opcoes.filter((o) => o.tagName === 'BUTTON' && o.className !== 'arma').forEach((b, i) => { b.dataset.k = String(i + 1); });
      menu.replaceChildren(...(ator && meu && !pend && combate.agiu ? [h('small', {}, 'Ação usada.')] : []), ...opcoes);
      mira?.();
    },
  };
}
