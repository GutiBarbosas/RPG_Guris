import { db, configurado } from './core/supabase.js';
import { h, botao, avisar } from './core/dom.js';
import { iniciarSync, registrarTela, atualizar } from './core/sync.js';
import { telaEntrada, telaPendente, carregarPerfil, sair } from './auth/auth.js';
import { abaPersonagem } from './personagens/ficha.js';
import { abaCombate } from './combates/combate.js';
import { abaMestre } from './mestre/mestre.js';
import { haPendencias } from './core/campo.js';

const raiz = document.getElementById('app');
let usuarioAtual; // undefined = ainda não decidido

async function montar(sessao) {
  const id = sessao?.user.id ?? null;
  if (id === usuarioAtual) return;
  if (usuarioAtual) { location.reload(); return; } // troca de conta/saída: estado limpo
  usuarioAtual = id;
  if (!id) { telaEntrada(raiz); return; }
  let perfil;
  try { perfil = await carregarPerfil(id); }
  catch (e) {
    usuarioAtual = undefined;
    avisar('Não foi possível conectar: ' + e.message);
    setTimeout(() => montar(sessao), 4000);
    return;
  }
  avisar('');
  if (!perfil) { raiz.replaceChildren(h('p', {}, 'Conta sem perfil. Peça ao mestre para verificar o banco.'), botao('Sair', sair)); return; }
  if (!perfil.ativo) { telaPendente(raiz, perfil); return; }
  abrirMesa(perfil);
}

function abrirMesa(perfil) {
  const abas = [['Personagem', abaPersonagem(perfil)], ['Combate', abaCombate(perfil)]];
  // A aba só existe para o mestre; o banco também recusa os dados a qualquer outra conta.
  if (perfil.papel === 'mestre') abas.push(['Mestre', abaMestre()]);
  const botoes = abas.map(([nome], i) => h('button', { type: 'button', role: 'tab', onclick: () => escolher(i) }, nome));
  function escolher(i) {
    abas.forEach(([, a], j) => { a.el.hidden = i !== j; botoes[j].setAttribute('aria-selected', String(i === j)); });
    try { sessionStorage.setItem('aba', i); } catch { /* armazenamento indisponível */ }
    atualizar();
  }
  raiz.replaceChildren(
    h('header', {}, h('strong', {}, `${perfil.nome} (${perfil.papel})`), botao('Sair', async () => {
      if (haPendencias() && !confirm('Há alterações não salvas. Sair mesmo assim?')) return;
      await sair();
    })),
    h('nav', { role: 'tablist' }, botoes),
    ...abas.map(([, a]) => a.el));
  // Se o acesso for revogado (ou o papel mudar), a tela é recarregada.
  registrarTela(async () => {
    const p = await carregarPerfil(perfil.id);
    if (!p || !p.ativo || p.papel !== perfil.papel) location.reload();
  });
  abas.forEach(([, a]) => registrarTela(() => (a.el.hidden ? null : a.renderizar())));
  let inicial = 0;
  try { inicial = Number(sessionStorage.getItem('aba')) || 0; } catch { /* idem */ }
  if (!abas[inicial]) inicial = 0;
  escolher(inicial);
  iniciarSync();
}

if (!configurado) {
  raiz.replaceChildren(h('p', {}, 'Configuração ausente: preencha public/js/config.js (veja o README).'));
} else {
  // setTimeout evita chamar o Supabase de dentro do próprio callback de autenticação.
  db.auth.onAuthStateChange((_evento, sessao) => setTimeout(() => montar(sessao), 0));
}
