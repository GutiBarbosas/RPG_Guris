// Aba Vantagens: o jogador pede, o mestre aprova. Os limites são conferidos no banco.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

export function vantagens(id, ehMestre) {
  const el = h('div');
  let cat, sel, salvo, aprovadas = [], assinatura = '';
  const rpc = async (nome, args) => { await exec(db.rpc(nome, args)); atualizar(); };
  const igual = (a, b) => [...a].sort().join() === [...b].sort().join();

  function desenhar() {
    const soma = (d) => cat.filter((v) => v.desvantagem === d && sel.has(v.id)).reduce((t, v) => t + v.pontos, 0);
    const livres = 4 + Math.min(soma(true), 4) - soma(false);
    const mudou = !igual(sel, salvo);
    const situacao = mudou ? 'Alterações não enviadas.' : igual(salvo, aprovadas) ? (salvo.length ? 'Aprovado pelo mestre.' : 'Nada escolhido.') : 'Aguardando o mestre.';
    const item = (v) => h('label', { className: 'vantagem' },
      h('input', { type: 'checkbox', checked: sel.has(v.id), onchange: (e) => { sel[e.target.checked ? 'add' : 'delete'](v.id); desenhar(); } }),
      h('span', {}, h('strong', {}, v.nome), ` (${v.desvantagem ? 'dá' : 'custa'} ${v.pontos}, ${v.categoria})`,
        aprovadas.includes(v.id) ? ' ✔' : '', h('br'), h('small', { className: 'suave' }, v.efeito)));
    const grupo = (titulo, d) => {
      const det = h('details', { open: el.dataset[d ? 'd' : 'v'] === '1' }, h('summary', {}, titulo), cat.filter((v) => v.desvantagem === d).map(item));
      det.addEventListener('toggle', () => { el.dataset[d ? 'd' : 'v'] = det.open ? '1' : ''; });
      return det;
    };
    el.replaceChildren(
      h('p', { role: 'status' }, h('strong', {}, `Pontos livres: ${livres}. `), situacao),
      h('p', { className: 'suave' }, 'Desvantagens devolvem no máximo 4 pontos. Vida, Vigor, iniciativa, custos de Vigor e níveis de fruta e Haki já valem depois de aprovados. Os usos de luta aparecem na aba Combate. Efeitos de história o mestre aplica na mesa.'),
      grupo('Vantagens', false), grupo('Desvantagens', true),
      h('div', { className: 'linha' },
        botao(ehMestre ? 'Salvar e aprovar' : 'Enviar ao mestre', async () => {
          await exec(db.rpc('salvar_vantagens', { p_id: id, p_ids: [...sel] }));
          if (ehMestre) await exec(db.rpc('aprovar_vantagens', { p_id: id }));
          salvo = [...sel]; atualizar();
        }),
        ehMestre && !mudou && !igual(salvo, aprovadas) ? botao('Aprovar pedido', () => rpc('aprovar_vantagens', { p_id: id })) : null,
        ehMestre ? botao('Nova sessão (renova os usos de todos)', () => rpc('nova_sessao', {})) : null,
        mudou ? botao('Desfazer', () => { sel = new Set(salvo); desenhar(); }) : null));
  }

  return {
    el,
    async renderizar(p) {
      if (p.sistema !== 'd10') { el.textContent = 'Monte o personagem para escolher vantagens.'; assinatura = ''; return; }
      let linha;
      try {
        cat ??= await exec(db.from('vantagens').select('*').order('categoria').order('nome'));
        linha = await exec(db.from('vantagens_ficha').select('*').eq('personagem_id', id).maybeSingle());
      } catch (e) { el.textContent = 'Vantagens indisponíveis. Confira se a migração 016 foi aplicada. ' + e.message; return; }
      const nova = JSON.stringify(linha);
      if (nova === assinatura) return;
      // Não apaga o que a pessoa está escolhendo quando chega uma atualização.
      const editando = sel && !igual(sel, salvo);
      assinatura = nova; salvo = linha?.pedido ?? []; aprovadas = linha?.aprovadas ?? [];
      if (!editando) sel = new Set(salvo);
      desenhar();
    },
  };
}
