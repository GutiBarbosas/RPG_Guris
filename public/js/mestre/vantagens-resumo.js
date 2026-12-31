// Resumo das vantagens aprovadas e pedidas, só na aba Mestre.
import { db, exec } from '../core/supabase.js';
import { h } from '../core/dom.js';

export function resumoVantagens() {
  const corpo = h('div');
  const el = h('details', {}, h('summary', {}, 'Vantagens e desvantagens do grupo'), corpo);
  let assinatura = '';
  return {
    el,
    async renderizar() {
      let cat, fichas, pers;
      try {
        [cat, fichas, pers] = await Promise.all([
          exec(db.from('vantagens').select('*')),
          exec(db.from('vantagens_ficha').select('*')),
          exec(db.from('personagens').select('id,nome').order('nome')),
        ]);
      } catch (e) { corpo.textContent = 'Indisponível. Confira as migrações 016 e 017. ' + e.message; return; }
      const nova = JSON.stringify([fichas, pers]);
      if (nova === assinatura) return;
      assinatura = nova;
      const porId = new Map(cat.map((v) => [v.id, v]));
      const blocos = pers.map((p) => {
        const f = fichas.find((x) => x.personagem_id === p.id);
        if (!f || (!f.aprovadas.length && !f.pedido.length)) return null;
        const pendente = [...f.pedido].sort().join() !== [...f.aprovadas].sort().join();
        return h('section', {}, h('h3', {}, p.nome),
          pendente ? h('p', {}, h('strong', {}, 'Há um pedido esperando sua aprovação na ficha.')) : null,
          h('ul', {}, f.aprovadas.map((id) => porId.get(id)).filter(Boolean).map((v) =>
            h('li', {}, h('strong', {}, v.nome), ` (${v.desvantagem ? 'desvantagem' : 'vantagem'}): ${v.efeito}`))));
      }).filter(Boolean);
      corpo.replaceChildren(...(blocos.length ? blocos : [h('p', { className: 'suave' }, 'Ninguém escolheu ainda.')]));
    },
  };
}
