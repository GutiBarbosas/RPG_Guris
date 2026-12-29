// Sincronização: Supabase Realtime avisa que algo mudou e as telas relêem o banco.
// Uma releitura periódica cobre quedas do Realtime.
import { db } from './supabase.js';
import { avisar } from './dom.js';

const telas = new Set();
let rodando = false, denovo = false, espera, relogio, aoVivo = false;

export const registrarTela = (fn) => telas.add(fn);

export function atualizar() {
  clearTimeout(espera);
  espera = setTimeout(rodar, 150);
}

async function rodar() {
  if (rodando) { denovo = true; return; }
  rodando = true;
  try {
    for (const fn of telas) await fn();
    avisar(navigator.onLine ? '' : 'Sem conexão. Alterações ainda não salvas ficam marcadas.');
  } catch (e) {
    avisar('Não foi possível atualizar: ' + e.message + ' Tentando novamente…');
  } finally {
    rodando = false;
    if (denovo) { denovo = false; atualizar(); }
  }
}

function agendar() {
  clearInterval(relogio);
  relogio = setInterval(() => { if (!document.hidden) atualizar(); }, aoVivo ? 30000 : 5000);
}

export function iniciarSync() {
  db.channel('mesa')
    .on('postgres_changes', { event: '*', schema: 'public' }, atualizar)
    .subscribe((s) => { aoVivo = s === 'SUBSCRIBED'; agendar(); if (aoVivo) atualizar(); });
  agendar();
  window.addEventListener('online', atualizar);
  window.addEventListener('offline', () => avisar('Sem conexão. Alterações ainda não salvas ficam marcadas.'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar(); });
  atualizar();
}
