// Grade de níveis (1 a 20): o que libera em cada nível para este personagem. Só leitura.
import { h } from '../core/dom.js';
import { XP_NIVEL } from '../regras/regras.js';
import { textoPremio } from './explicar.js';

const nivelHaki = (min, d) => (d <= 3 ? min + 2 * (d - 1) : d === 4 ? min + 10 : min + 14);

/** O que cada nível (1 a 20) libera para este personagem. */
export function liberacoes(p, cat) {
  const linhas = Array.from({ length: 20 }, () => []);
  const por = (n, texto) => linhas[n - 1]?.push(texto);
  const fruta = cat.frutas.find((f) => f.id === p.fruta_id);
  for (const x of cat.habilidades) {
    const rotulo = { classe: x.dono === p.classe_id && 'Classe', raca: x.dono === p.raca_id && 'Raça',
      fruta: x.dono === p.fruta_id && fruta?.nome, tecnica: 'Técnica' }[x.origem];
    if (rotulo) por(x.nivel, `${rotulo}: ${x.nome} — ${x.descricao}`);
    if (x.origem === 'haki') {
      const t = cat.haki_tipos.find((k) => k.id === x.dono);
      if (t) por(nivelHaki(t.nivel_minimo, x.nivel), `${t.nome} ${x.nivel}: ${x.nome} — ${x.descricao} (o mestre concede)`);
    }
  }
  for (let n = 2; n <= 20; n++) {
    por(n, '+1 ponto de técnica');
    por(n, '+1 ponto de talento');
    const premio = textoPremio(cat, n);
    if (premio) por(n, premio);
  }
  por(11, 'Nova perícia treinada');
  por(12, '+2 pontos de atributo');
  por(15, 'Expertise em mais uma perícia');
  por(16, '+2 pontos de atributo');
  por(19, 'Nova perícia treinada');
  por(2, 'Nova perícia treinada');
  por(3, 'Arma Wazamono (+1 dano)');
  por(4, '+2 pontos de atributo');
  por(4, 'Habilidades podem ir ao nível II (+2 dano ou cura; efeitos: +1 turno)');
  por(5, 'Especialização de classe');
  por(5, 'Arma Ryo Wazamono (+2 dano)');
  por(7, 'Habilidades podem ir ao nível III (+2 de novo e −1 de Vigor; efeitos: +1 turno)');
  por(7, 'Arma O Wazamono (+2 dano, +1 acerto)');
  por(8, '+2 pontos de atributo');
  por(9, 'Expertise em uma perícia');
  por(9, 'Arma Saijo O Wazamono (+3 dano, +1 acerto, poder único)');
  return linhas;
}

export function trilha(p, cat) {
  const linhas = liberacoes(p, cat);
  return h('details', { className: 'cartao' }, h('summary', {}, 'Grade de níveis'),
    linhas.map((l, i) => h('div', {},
      h('h3', {}, `Nível ${i + 1} · ${XP_NIVEL[i]} XP${p.nivel === i + 1 ? ' ← você está aqui' : p.nivel > i ? ' ✔' : ' 🔒'}`),
      h('ul', {}, l.map((t) => h('li', {}, t))))));
}
