// Vantagens ativáveis no combate. O banco só devolve as fichas que a pessoa pode ver.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

const ATIVAS = { golpe_assinatura: 'Golpe assinatura', municao_especial: 'Munição especial', lamina_envenenada: 'Lâmina envenenada',
  arma_de_kairouseki: 'Arma de Kairouseki', companheiro_de_batalha: 'Companheiro de batalha', atirador_de_elite: 'Atirador de elite',
  karate_dos_homens_peixe: 'Karatê (luta na água)', pele_de_aco: 'Pele de aço', prodigio_da_observacao: '+3 para Desviar',
  mestre_das_espadas: 'Atacar duas vezes', rokushiki_basico: 'Rokushiki', segundo_ar: 'Segundo ar', medico_de_campo: 'Médico de campo',
  clima_tact: 'Clima-Tact', chute_em_chamas: 'Chute em chamas', dial_de_impacto: 'Dial de Impacto', carne_e_remedio: 'Carne é remédio',
  voz_de_todas_as_coisas: 'Voz de todas as coisas', despertar_precoce: 'Despertar precoce', centelha_de_haki: 'Centelha de Haki', provocador: 'Provocador' };

export function painelPoderes() {
  const el = h('div');
  return {
    el,
    async renderizar(combate, participantes) {
      let fichas = [];
      try { fichas = await exec(db.from('vantagens_ficha').select('*')); } catch { /* migração pendente */ }
      el.replaceChildren(...participantes.filter((p) => p.personagem_id && p.vida_atual > 0).map((p) => {
        const f = fichas.find((x) => x.personagem_id === p.personagem_id);
        const botoes = (f?.aprovadas ?? []).filter((v) => ATIVAS[v]).map((v) => {
          const uso = combate.usos?.[`v:${p.id}:${v}`] ?? (f.usos_sessao?.includes(v) ? 'usada' : null);
          return botao(ATIVAS[v] + (uso === 'armada' ? ' (ativo)' : uso ? ' (usado)' : ''),
            async () => { await exec(db.rpc('usar_vantagem', { p_part: p.id, p_v: v })); atualizar(); }, { disabled: Boolean(uso) });
        });
        return botoes.length ? h('div', { className: 'comandos' }, h('strong', {}, p.nome), botoes) : null;
      }).filter(Boolean));
    },
  };
}
