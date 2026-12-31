// Mestre: multiplicador de HP de jogadores e inimigos.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

export function painelHp() {
  const valor = h('input', { type: 'number', min: 1, max: 15, step: 1, 'aria-label': 'Multiplicador de HP' });
  const atual = h('p', { role: 'status' });
  const ler = async () => {
    const [a] = await exec(db.from('ajustes').select('hp_mult'));
    valor.value = a.hp_mult;
    atual.textContent = `Valendo agora: ×${a.hp_mult}`;
  };
  ler().catch(() => { atual.textContent = 'Não consegui ler o multiplicador. Rode a migração 021.'; });
  return h('section', {}, h('h2', {}, 'HP das lutas'), atual,
    h('p', { className: 'suave' }, 'De 1 a 15. Vale para jogadores, inimigos, cura e dano por turno. Mude fora de combate. Vida de inimigo digitada depois de criado não é multiplicada.'),
    h('div', { className: 'linha' }, valor, botao('Aplicar', async () => {
      await exec(db.rpc('definir_multiplicador_hp', { p_mult: Number(valor.value) }));
      await ler(); atualizar();
    })));
}
