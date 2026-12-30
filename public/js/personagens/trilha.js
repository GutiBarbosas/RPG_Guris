// Grade de níveis (1 a 10): o que libera em cada nível para este personagem. Só leitura.
import { h } from '../core/dom.js';
import { XP_NIVEL } from '../regras/regras.js';

export function trilha(p, cat) {
  const linhas = Array.from({ length: 10 }, () => []);
  const por = (n, texto) => linhas[n - 1]?.push(texto);
  const fruta = cat.frutas.find((f) => f.id === p.fruta_id);
  for (const x of cat.habilidades) {
    const rotulo = { classe: x.dono === p.classe_id && 'Classe', raca: x.dono === p.raca_id && 'Raça',
      fruta: x.dono === p.fruta_id && fruta?.nome, tecnica: 'Técnica' }[x.origem];
    if (rotulo) por(x.nivel, `${rotulo}: ${x.nome} — ${x.descricao}`);
    if (x.origem === 'haki') {
      const t = cat.haki_tipos.find((k) => k.id === x.dono);
      if (t) por(t.nivel_minimo + 2 * (x.nivel - 1), `${t.nome} ${x.nivel}: ${x.nome} — ${x.descricao} (o mestre concede)`);
    }
  }
  for (let n = 2; n <= 10; n++) por(n, '+1 ponto de técnica');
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
  return h('details', { className: 'cartao' }, h('summary', {}, 'Grade de níveis'),
    linhas.map((l, i) => h('div', {},
      h('h3', {}, `Nível ${i + 1} · ${XP_NIVEL[i]} XP${p.nivel === i + 1 ? ' ← você está aqui' : p.nivel > i ? ' ✔' : ' 🔒'}`),
      h('ul', {}, l.map((t) => h('li', {}, t))))));
}
