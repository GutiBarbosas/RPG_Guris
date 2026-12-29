// Gravação com proteção contra sobrescrita: só grava se o valor no banco ainda é
// o que o usuário tinha na tela (base), usando a coluna "versao" como trava.
import { db, exec } from './supabase.js';

export class Conflito extends Error {
  constructor(atual) { super('Alterado por outra pessoa.'); this.atual = atual; }
}

/** A pessoa desistiu da alteração: o campo volta ao valor anterior. */
export class Cancelado extends Error {}

/** Vida máxima: avisa antes de uma redução que também derruba a vida atual. */
export async function salvarVidaMax(tabela, id, base, novo) {
  const r = await exec(db.from(tabela).select('vida_atual').eq('id', id).single());
  if (novo >= 0 && novo < r.vida_atual
      && !confirm(`Vida máxima ${novo} é menor que a vida atual (${r.vida_atual}). A vida atual será reduzida para ${novo}. Continuar?`)) {
    throw new Cancelado();
  }
  return salvarCampo(tabela, { id }, 'vida_max', base, novo);
}

const filas = new Map(); // uma gravação por vez em cada registro

export function salvarCampo(tabela, chave, coluna, base, novo) {
  const id = tabela + JSON.stringify(chave);
  const anterior = filas.get(id) || Promise.resolve();
  const proxima = anterior.catch(() => {}).then(() => gravar(tabela, chave, coluna, base, novo));
  filas.set(id, proxima);
  return proxima;
}

async function gravar(tabela, chave, coluna, base, novo) {
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const atual = await exec(db.from(tabela).select(`${coluna},versao`).match(chave).maybeSingle());
    if (!atual) throw new Error('Registro não encontrado (foi removido ou você perdeu o acesso).');
    const valor = atual[coluna];
    if (valor !== base && valor !== novo) throw new Conflito(valor);
    const linhas = await exec(db.from(tabela).update({ [coluna]: novo })
      .match(chave).eq('versao', atual.versao).select(coluna));
    if (linhas.length) return linhas[0][coluna]; // confirmado pelo banco
  }
  throw new Error('O banco não confirmou a gravação (sem permissão ou muitas alterações simultâneas).');
}
