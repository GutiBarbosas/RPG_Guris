// Aparência de cada linha dos acontecimentos. Só lê o texto que o banco gravou.
export function classeEvento(texto) {
  if (texto.startsWith('🏆')) return 'ev-premio';
  if (texto.startsWith('✨')) return 'ev-golpe';
  if (texto.startsWith('🎲')) {
    const d = texto.match(/D10 \[(\d+)\]/)?.[1];
    return d === '10' ? 'ev-dado ev-critico' : d === '1' ? 'ev-dado ev-falha' : 'ev-dado';
  }
  if (texto.includes('CRÍTICO')) return 'ev-critico';
  if (/: (errou|FALHA CRÍTICA)/.test(texto)) return 'ev-falha';
  if (/recupera \d+ PV|: cura de \d+/.test(texto)) return 'ev-cura';
  if (/\d+ de dano$|sofre \d+|: dano de \d+/.test(texto)) return 'ev-dano';
  return '';
}
