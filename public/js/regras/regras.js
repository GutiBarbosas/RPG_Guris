// Fórmulas do sistema D10. Funções puras: usadas na prévia da criação e nas simulações.
// O valor oficial é sempre o calculado no banco (supabase/migrations/003_sistema_d10.sql);
// um teste confere que os dois lados dão o mesmo resultado.
export const ATRIBUTOS = [['forca', 'Força'], ['destreza', 'Destreza'], ['constituicao', 'Constituição'],
  ['inteligencia', 'Inteligência'], ['sabedoria', 'Sabedoria'], ['carisma', 'Carisma']];
export const DIFICULDADES = [['Muito fácil', 6], ['Fácil', 8], ['Normal', 11], ['Difícil', 14], ['Muito difícil', 17], ['Extraordinária', 20]];
export const XP_NIVEL = [0, 150, 375, 700, 1100, 1500, 2000, 2600, 3300, 4000,
  4800, 5600, 6500, 7400, 8400, 9400, 10500, 11600, 12800, 14000];
export const PONTOS = 8, MAX_DISTRIBUICAO = 14, MAX_ATRIBUTO = 18;

export const modificador = (valor) => Math.floor((valor - 10) / 2);
export const pvMaximo = (basePv, con, nivel) => Math.max(1, basePv + modificador(con) * 2 + 2 * (nivel - 1));
export const vigorMaximo = (baseVigor, con, sab, nivel) => baseVigor + nivel + Math.max(modificador(con), modificador(sab), 0);
export const defesa = (des, armadura = 0) => 7 + modificador(des) + armadura;
export const nivelPorXp = (xp) => XP_NIVEL.filter((m) => xp >= m).length;

/** Valida a distribuição inicial e devolve os atributos finais (lança erro com o motivo). */
export function atributosIniciais(distribuicao, attrClasse, attrRaca) {
  const final = {};
  let gastos = 0;
  for (const [k, nome] of ATRIBUTOS) {
    const p = distribuicao[k] ?? 0;
    if (!Number.isInteger(p) || p < 0) throw new Error(`Pontos inválidos em ${nome}.`);
    if (10 + p > MAX_DISTRIBUICAO) throw new Error(`${nome} não pode passar de ${MAX_DISTRIBUICAO} na distribuição.`);
    gastos += p;
    final[k] = 10 + p + (k === attrClasse ? 2 : 0) + (k === attrRaca ? 1 : 0);
    if (final[k] > 16) throw new Error(`${nome} não pode passar de 16 na criação.`);
  }
  if (gastos !== PONTOS) throw new Error(`Distribua exatamente ${PONTOS} pontos (usados: ${gastos}).`);
  return final;
}

/** Chance de acertar: D10 + bônus >= DEF; 10 natural sempre acerta e 1 natural sempre erra. */
export const chanceAcerto = (bonus, def) => Math.min(0.9, Math.max(0.1, (11 - (def - bonus)) / 10));

/** Dano = base da arma/técnica + modificador (metade em arma de fogo/leve à distância) + metade da proficiência. */
export const danoAtaque = ({ base, mod, prof, fogo = false, bonusItem = 0, critico = false }) =>
  Math.max(1, base + (fogo ? Math.floor(mod / 2) : mod) + Math.floor(prof / 2) + bonusItem + (critico ? 3 : 0));
