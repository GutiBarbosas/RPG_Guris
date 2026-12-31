// Sussurros: recados que o dono da ficha lê, e anotações secretas (só do mestre).
import { db, exec } from '../core/supabase.js';
import { h, botao, lista, quando } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo } from '../core/registro.js';
import { atualizar } from '../core/sync.js';

const SECRETAS = [['segredos', 'Segredos'], ['informacoes_ocultas', 'Informações ocultas'],
  ['consequencias', 'Consequências'], ['observacoes', 'Observações']];

export function painelRecados(id, ehMestre) {
  const itens = h('div');
  const listar = lista(itens);
  const vazio = h('p', { className: 'suave' });
  const texto = h('textarea', { maxLength: 2000, placeholder: 'Ex.: só você percebeu o navio se aproximando', 'aria-label': 'Sussurro' });
  const secretas = h('div');
  const campos = {};
  let criado = false;
  const el = h('section', {}, h('h2', {}, 'Sussurros do Mestre'), vazio, itens,
    ehMestre ? [texto, botao('Sussurrar ao jogador', async () => {
      if (!texto.value.trim()) throw new Error('Escreva o recado.');
      await exec(db.from('recados').insert({ personagem_id: id, texto: texto.value.trim() }));
      texto.value = ''; atualizar();
    }), h('details', {}, h('summary', {}, 'Anotações secretas (o jogador não vê)'), secretas)] : null);

  return {
    el,
    async renderizar() {
      const recados = await exec(db.from('recados').select('*').eq('personagem_id', id).order('id', { ascending: false }).limit(30));
      el.hidden = !ehMestre && !recados.length;
      vazio.textContent = recados.length ? '' : 'Nenhum recado enviado.';
      listar(recados, (r) => r.id, (r) => ({
        el: h('div', { className: 'cartao' }, h('div', {}, r.texto), h('span', { className: 'suave' }, quando(r.criado_em)),
          ehMestre ? botao('Apagar', async () => {
            if (!confirm('Apagar este recado?')) return;
            await exec(db.from('recados').delete().eq('id', r.id)); atualizar();
          }, { className: 'perigo' }) : null),
        atualizar() {},
      }));
      if (!ehMestre) return;
      let linha = await exec(db.from('sussurros').select('*').eq('personagem_id', id).maybeSingle());
      if (!linha) {
        await exec(db.from('sussurros').upsert({ personagem_id: id }, { onConflict: 'personagem_id', ignoreDuplicates: true }));
        linha = await exec(db.from('sussurros').select('*').eq('personagem_id', id).single());
      }
      if (!criado) {
        criado = true;
        for (const [coluna, rotulo] of SECRETAS) {
          campos[coluna] = campo({ rotulo, tipo: 'textarea', valor: linha[coluna],
            salvar: (b, n) => salvarCampo('sussurros', { personagem_id: id }, coluna, b, n) });
          secretas.append(campos[coluna].el);
        }
      }
      for (const [coluna] of SECRETAS) campos[coluna].atualizar(linha[coluna]);
    },
  };
}
