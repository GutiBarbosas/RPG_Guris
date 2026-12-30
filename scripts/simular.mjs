// Simulação de duelos (Monte Carlo com semente fixa). Uso: node scripts/simular.mjs
import { pvMaximo, vigorMaximo, defesa, modificador, chanceAcerto, danoAtaque } from '../public/js/regras/regras.js';
let s = 12345;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const d10 = () => 1 + Math.floor(rnd() * 10);

// Atributos por nível: +2 pontos no 4 e no 8 (vão para o atributo de ataque e CON).
function montar(c, nivel) {
  const a = { ...c.attr };
  for (const n of [4, 8]) if (nivel >= n) { a[c.usa] += 1; a.constituicao += 1; }
  const prof = nivel >= 9 ? 4 : 2;
  return { ...c, nivel, a, prof, pv: pvMaximo(c.pvBase, a.constituicao, nivel) + (c.pvExtra || 0),
    vigor: vigorMaximo(c.vigorBase, a.constituicao, a.sabedoria, nivel), def: defesa(a.destreza, c.armadura),
    mod: modificador(a[c.usa]), ini: modificador(a.destreza) };
}
const A = (forca, destreza, constituicao, inteligencia, sabedoria, carisma) => ({ forca, destreza, constituicao, inteligencia, sabedoria, carisma });
export const PERSONAGENS = {
  'Força (combatente, arma pesada)': { pvBase: 16, vigorBase: 5, attr: A(16, 11, 14, 10, 10, 10), usa: 'forca', arma: 7, armadura: 3 },
  'Destreza (atirador)': { pvBase: 12, vigorBase: 6, attr: A(10, 16, 13, 10, 12, 10), usa: 'destreza', arma: 5, fogo: true, armadura: 1, bonusItem: 1 },
  'Logia (espadachim)': { pvBase: 14, vigorBase: 5, attr: A(10, 16, 14, 10, 11, 10), usa: 'destreza', arma: 3, leve: true, armadura: 1, reducao: 1 },
  'Espadachim com lâmina lendária': { pvBase: 14, vigorBase: 5, attr: A(16, 12, 14, 10, 10, 10), usa: 'forca', arma: 5, bonusItem: 1, armadura: 2 },
  'Combatente sem fruta': { pvBase: 16, vigorBase: 5, attr: A(16, 12, 14, 10, 10, 10), usa: 'forca', arma: 5, armadura: 2 },
  'Usuário de Haki (armamento)': { pvBase: 16, vigorBase: 5, attr: A(16, 12, 14, 10, 10, 10), usa: 'forca', arma: 5, armadura: 2, haki: true },
  'Suporte (médico)': { pvBase: 12, vigorBase: 7, attr: A(10, 14, 13, 16, 11, 10), usa: 'destreza', arma: 3, leve: true, armadura: 1, cura: 6 },
};
function turno(x, y) {
  if (x.cura && x.hp <= x.pv / 2 && x.vg >= 2) { x.vg -= 2; x.hp = Math.min(x.pv, x.hp + x.cura + modificador(x.a.inteligencia) + Math.floor(x.nivel / 2)); return 0; }
  let base = x.arma, custo = 0;
  // técnica = arma +2; avançada = arma +4
  if (x.nivel >= 7 && x.vg >= 4) { base = x.arma + 4; custo = 4; } else if (x.nivel >= 3 && x.vg >= 2) { base = x.arma + 2; custo = 2; }
  x.vg -= custo;
  // Haki de Armamento: 2 de vigor, +2 de dano por 3 ataques e atravessa a redução de Logia.
  if (x.haki && x.nivel >= 3 && !x.hk && x.vg >= 2) { x.vg -= 2; x.hk = 3; }
  const haki = x.hk > 0; if (haki) x.hk--;
  const d = d10();
  if (d === 1 || (d !== 10 && d + x.mod + x.prof < y.def)) return 0;
  const dano = Math.max(1, danoAtaque({ base, mod: x.mod, prof: x.prof, fogo: x.fogo, bonusItem: x.bonusItem, critico: d === 10 }) + (haki ? 2 : 0) - (haki ? 0 : y.reducao || 0));
  y.hp -= dano; return dano;
}
export function duelo(p1, p2, vezes = 4000) {
  let v = 0, turnos = 0, acertos = 0, ataques = 0, dano = 0, gasto = 0;
  for (let i = 0; i < vezes; i++) {
    const x = { ...p1, hp: p1.pv, vg: p1.vigor }, y = { ...p2, hp: p2.pv, vg: p2.vigor };
    let [a, b] = i % 2 ? [x, y] : [y, x], t = 0; // alterna quem começa: isola a vantagem da iniciativa
    while (x.hp > 0 && y.hp > 0 && t < 60) { const r = turno(a, b); if (a === x) { ataques++; if (r) acertos++; dano += r; } t++; [a, b] = [b, a]; }
    if (x.hp > y.hp) v++;
    turnos += t / 2; gasto += p1.vigor - x.vg;
  }
  return { vitoria: v / vezes, rodadas: turnos / vezes, acerto: acertos / ataques, dano: dano / ataques, vigor: gasto / vezes };
}
// Duplas: alvo = inimigo mais ferido; o suporte cura o aliado mais ferido abaixo de 60%.
export function duplas(t1, t2, vezes = 4000) {
  let v = 0;
  for (let i = 0; i < vezes; i++) {
    const lado = (t, n) => t.map((p) => ({ ...p, hp: p.pv, vg: p.vigor, n }));
    const a = lado(t1, 1), b = lado(t2, 2);
    const ordem = [...a, ...b].map((p) => [d10() + p.ini, p]).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
    const vivos = (l) => l.filter((p) => p.hp > 0);
    for (let r = 0; r < 30 && vivos(a).length && vivos(b).length; r++) for (const eu of ordem) {
      if (eu.hp <= 0) continue;
      const meus = vivos(eu.n === 1 ? a : b), outros = vivos(eu.n === 1 ? b : a);
      if (!outros.length) break;
      const ferido = meus.sort((x, y) => x.hp / x.pv - y.hp / y.pv)[0];
      if (eu.cura && eu.vg >= 2 && ferido.hp < ferido.pv * 0.6) { eu.vg -= 2; ferido.hp = Math.min(ferido.pv, ferido.hp + eu.cura + modificador(eu.a.inteligencia) + Math.floor(eu.nivel / 2)); continue; }
      turno({ ...eu, cura: 0, get vg() { return eu.vg; }, set vg(x) { eu.vg = x; } }, outros.sort((x, y) => x.hp - y.hp)[0]);
    }
    if (vivos(a).length && !vivos(b).length) v++;
  }
  return v / vezes;
}
const nomes = Object.keys(PERSONAGENS);
for (const nivel of [1, 5, 10]) {
  console.log(`\n=== Nível ${nivel} ===`);
  console.log('personagem | PV | DEF | vigor | acerto médio | dano por ação | vitórias | rodadas | vigor gasto');
  for (const n of nomes) {
    const eu = montar(PERSONAGENS[n], nivel);
    const r = nomes.filter((o) => o !== n).map((o) => duelo(eu, montar(PERSONAGENS[o], nivel)));
    const m = (k) => r.reduce((t, x) => t + x[k], 0) / r.length;
    console.log(`${n} | ${eu.pv} | ${eu.def} | ${eu.vigor} | ${(m('acerto') * 100).toFixed(0)}% | ${m('dano').toFixed(1)} | ${(m('vitoria') * 100).toFixed(0)}% | ${m('rodadas').toFixed(1)} | ${m('vigor').toFixed(1)}`);
  }
}

console.log('\n=== Suporte em dupla (vitória contra Combatente + Espadachim lendário) ===');
for (const nivel of [1, 5, 10]) {
  const P = (n) => montar(PERSONAGENS[n], nivel);
  const rivais = [P('Combatente sem fruta'), P('Espadachim com lâmina lendária')];
  const com = duplas([P('Combatente sem fruta'), P('Suporte (médico)')], rivais);
  const sem = duplas([P('Combatente sem fruta'), P('Destreza (atirador)')], rivais);
  console.log(`nível ${nivel}: combatente+médico ${(com * 100).toFixed(0)}% | combatente+atirador ${(sem * 100).toFixed(0)}%`);
}
