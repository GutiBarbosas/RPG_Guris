// Tela de subida de nível: aparece para o dono da ficha quando o nível aumenta. Só leitura.
import { db } from '../core/supabase.js';
import { h } from '../core/dom.js';
import { liberacoes } from './trilha.js';

const ESCOLHAS = { pericia: 'nova perícia', atributo: 'ponto(s) de atributo', especializacao: 'especialização', expertise: 'especialidade em perícia' };
// O último nível já visto fica guardado no navegador de cada jogador.
const ler = (k) => { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } };
const gravar = (k, n) => { try { localStorage.setItem(k, String(n)); } catch { /* sem armazenamento: não avisa */ } };

export async function avisarSubida(p, cat, pendencias, escolhas) {
  const { data } = await db.auth.getSession();
  if (data.session?.user.id !== p.dono_id) return;
  const chave = `nivel-visto:${p.id}`, visto = ler(chave);
  if (!visto || p.nivel <= visto) { gravar(chave, p.nivel); document.querySelector('dialog.subida')?.remove(); return; }
  // Só o que é ganho de verdade: Haki e armas dependem do mestre.
  const linhas = liberacoes(p, cat).map((l) => l.filter((t) => !t.endsWith('(o mestre concede)') && !t.startsWith('Arma ')));
  const falta = Object.entries(pendencias ?? {}).filter(([k, n]) => n > 0 && ESCOLHAS[k]).map(([k, n]) => `${n} ${ESCOLHAS[k]}`);
  const fechar = (irEscolher) => {
    gravar(chave, p.nivel); tela.close(); tela.remove();
    if (irEscolher) escolhas.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const tela = h('dialog', { className: 'subida', 'aria-label': 'Subida de nível' },
    h('p', { className: 'subida-selo' }, 'Subiu de nível!'),
    h('p', { className: 'subida-numero' }, String(p.nivel)),
    h('p', { className: 'suave' }, `${p.nome} · cada nível também dá +2 PV (vezes o multiplicador de vida) e +1 de Vigor`),
    linhas.slice(visto, p.nivel).map((l, i) => h('div', {}, h('h3', {}, `Nível ${visto + i + 1}`), h('ul', {}, l.map((t) => h('li', {}, t))))),
    h('p', { className: 'suave' }, 'Haki e armas novas podem ficar disponíveis com o mestre; veja a Grade de níveis.'),
    falta.length ? h('p', { className: 'subida-falta' }, `Falta escolher: ${falta.join(', ')}.`) : null,
    h('div', { className: 'linha' },
      falta.length ? h('button', { type: 'button', onclick: () => fechar(true) }, 'Escolher agora') : null,
      h('button', { type: 'button', onclick: () => fechar(false) }, 'Fechar')));
  tela.addEventListener('cancel', () => gravar(chave, p.nivel));
  tela.addEventListener('close', () => tela.remove());
  document.querySelector('dialog.subida')?.remove();
  document.body.append(tela);
  tela.showModal();
  tela.scrollTop = 0;
}
