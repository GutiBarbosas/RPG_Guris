// Destaques da ficha: card do personagem, trilha de Haki, técnicas e arma. Só leitura.
import { db, exec } from '../core/supabase.js';
import { h } from '../core/dom.js';

const ICONE = {
  observacao: '<path d="M8 40Q40 8 72 40Q40 72 8 40Z"/><circle cx="40" cy="40" r="11"/>',
  armamento: '<path d="M40 6L70 18V42Q66 64 40 76Q14 64 10 42V18Z"/><path d="M26 40L37 52L56 28"/>',
  rei: '<path d="M46 4L20 44H38L30 76L62 32H44Z"/>',
};
function icone(tipo) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 80 80');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONE[tipo] || ICONE.rei; // texto fixo, sem dados do usuário
  return s;
}

export function destaques() {
  const foto = h('img', { alt: '', hidden: true });
  const semFoto = h('p', {}, 'Escolha o seu personagem na aba Combate para ele aparecer aqui.');
  const nivel = h('span', { className: 'arte-nivel', title: 'Nível' });
  const nome = h('strong'), linha = h('span');
  const arte = h('section', { className: 'arte' }, nivel, foto, semFoto, h('div', { className: 'arte-nome' }, nome, linha));
  const haki = h('div', { className: 'haki' });
  const tecnicas = h('div'), arma = h('div');
  let dono, peca, assinatura = '';

  async function mostrarArte(p) {
    try {
      const r = await exec(db.from('cena_pecas').select('id').eq('dono_id', p.dono_id));
      const id = r[0]?.id ?? null;
      if (p.dono_id === dono && id === peca) return;
      const d = id ? await exec(db.from('cena_pecas').select('dados').eq('id', id).maybeSingle()) : null;
      dono = p.dono_id; peca = id;
      if (d) foto.src = d.dados;
      foto.hidden = !d; semFoto.hidden = Boolean(d);
    } catch { /* a cena é opcional: a ficha continua sem a imagem */ }
  }

  return {
    arte, haki, tecnicas, arma,
    async atualizar(p, cat, itens, hakis, habs) {
      await mostrarArte(p);
      nivel.textContent = p.nivel;
      nome.textContent = p.nome;
      linha.textContent = [p.classe, p.raca].filter(Boolean).join(' · ');
      const vant = (await exec(db.from('vantagens_ficha').select('aprovadas').eq('personagem_id', p.id).maybeSingle()))?.aprovadas ?? [];
      const nova = JSON.stringify([hakis, habs, itens, cat.haki_tipos, vant]);
      if (nova === assinatura) return;
      assinatura = nova;
      haki.replaceChildren(...cat.haki_tipos.map((t) => {
        const dominio = hakis.find((k) => k.haki_id === t.id)?.nivel ?? 0;
        return h('div', { className: `haki-col ${t.id}${dominio ? ' desperto' : ''}` }, icone(t.id),
          h('h3', {}, t.nome),
          h('ol', {}, cat.habilidades.filter((x) => x.origem === 'haki' && x.dono === t.id).map((x) =>
            h('li', { className: x.nivel <= dominio ? 'liberado' : '' }, h('strong', {}, x.nome), h('span', {}, x.descricao),
              h('small', {}, `${x.nivel <= dominio ? 'Liberado' : 'Bloqueado'} · ${x.vigor} de Vigor`)))));
      }));
      const ativas = habs.filter((x) => !['passivo', 'narrativo'].includes(x.efeito?.tipo));
      tecnicas.replaceChildren(...(ativas.length ? ativas.map((x) => h('div', { className: 'tecnica' },
        h('div', {}, h('strong', {}, x.nome), h('span', {}, x.descricao)), h('b', { title: 'Custo de Vigor' }, String(x.vigor ?? 0))))
        : [h('p', { className: 'suave' }, 'Nenhuma técnica ainda.')]));
      const armas = itens.filter((i) => i.equipado && i.quantidade > 0)
        .map((i) => [i, cat.equipamentos.find((e) => e.id === i.equipamento_id)]).filter(([, e]) => e?.espaco === 'arma');
      // Mesma conta do banco (017/018): vantagem e grau da arma não somam, vale o maior.
      armas.sort(([, a], [, b]) => !!a.sorteio - !!b.sorteio);
      // Com duas armas, o bônus de dano das duas soma no golpe.
      const soma = armas.reduce((t, [, e]) => t + (e.bonus?.dano ?? 0), 0);
      const dano = (e) => {
        const grau = soma;
        const [nome, valor] = vant.includes('arma_lendaria') ? ['Arma lendária', 2] : vant.includes('arma_de_qualidade') ? ['Arma de qualidade', 1] : ['', 0];
        const extra = Math.max(0, valor - grau);
        return `Dano da arma: ${e.dano + grau + extra}` + (grau ? ` · ${armas.length > 1 ? 'armas' : 'grau'} +${grau}` : '')
          + (nome ? (extra ? ` · ${nome} +${extra}` : ` · ${nome} não soma com o grau`) : '');
      };
      arma.replaceChildren(...(armas.length ? armas.map(([i, e]) => h('div', { className: 'arma' },
        h('strong', {}, i.nome), h('span', {}, e.raridade), h('span', {}, dano(e)), h('span', {}, e.efeitos)))
        : [h('p', { className: 'suave' }, 'Nenhuma arma equipada.')]));
    },
  };
}
