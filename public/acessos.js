// Administração de acessos (somente mestre; o banco é quem impõe a regra).
import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

export function painelAcessos() {
  const corpo = h('div');
  const resumo = h('summary', {}, 'Acessos');
  const el = h('details', {}, resumo,
    h('p', { className: 'suave' }, 'Cada pessoa cria a própria conta em "Primeiro acesso"; você libera aqui (máximo de 5 jogadores ativos).'),
    corpo);
  const listar = lista(corpo);
  return {
    el,
    renderizar(perfis) {
      const jogadores = perfis.filter((p) => p.papel === 'jogador');
      resumo.textContent = `Acessos (${jogadores.filter((p) => p.ativo).length}/5 ativos, ${jogadores.filter((p) => !p.ativo).length} sem acesso)`;
      listar(jogadores, (p) => p.id, (p) => {
        let atual = p;
        const texto = h('span');
        const b = botao('', async () => {
          await exec(db.from('perfis').update({ ativo: !atual.ativo }).eq('id', atual.id).select('id'));
          atualizar();
        });
        return {
          el: h('div', { className: 'linha cartao' }, texto, b),
          atualizar(novo) {
            atual = novo;
            texto.textContent = `${novo.nome} (${novo.email || 'sem e-mail'}) — ${novo.ativo ? 'ativo' : 'sem acesso'}`;
            b.textContent = novo.ativo ? 'Desativar' : 'Liberar acesso';
          },
        };
      });
    },
  };
}
