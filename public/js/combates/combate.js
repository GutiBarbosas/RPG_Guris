// Aba Combate. Participantes guardam só dados públicos; segredos ficam em "monstros".
import { db, exec, ErroDeRede } from '../core/supabase.js';
import { h, botao, lista, quando } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo, Conflito } from '../core/registro.js';
import { miniatura } from '../core/imagens.js';
import { atualizar } from '../core/sync.js';
import { painelRolagens } from '../rolagens/rolagens.js';
import { painelMonstros } from '../monstros/monstros.js';
import { painelCena, LIMITE } from './cena.js';
import { pintarSprite, PADRAO, simples } from './sprites.js';
import { classeEvento } from './log.js';
import { painelEncerrar } from './encerrar.js';

const ordenar = (ps) => [...ps].sort((a, b) =>
  (b.iniciativa ?? -Infinity) - (a.iniciativa ?? -Infinity) || a.nome.localeCompare(b.nome, 'pt-BR'));
const rpc = async (nome, args) => { await exec(db.rpc(nome, args)); atualizar(); };

// Ajustes de vida sem confirmação do banco, por participante. Guardam a chave da
// operação: "Tentar de novo" repete a mesma e o banco não aplica duas vezes.
const ajustes = new Map();

function controleVida(participanteId) {
  const valor = h('input', { type: 'number', min: 1, placeholder: 'Pontos', 'aria-label': 'Pontos de dano ou cura' });
  const situacao = h('div', { className: 'estado erro', role: 'status' });
  const nomear = (a) => `${a.delta < 0 ? 'dano' : 'cura'} de ${Math.abs(a.delta)}`;

  function mostrar() {
    const a = ajustes.get(participanteId);
    if (!a || a.enviando) { situacao.replaceChildren(a ? `Enviando ${nomear(a)}…` : ''); return; }
    situacao.replaceChildren(`Sem confirmação: ${nomear(a)}. Pode ou não ter sido aplicado. `,
      botao('Tentar de novo', enviar),
      botao('Descartar', () => {
        if (!confirm(`Descartar? O ${nomear(a)} pode já ter sido aplicado: confira a vida e o histórico antes de repetir.`)) return;
        ajustes.delete(participanteId); valor.value = ''; mostrar(); atualizar();
      }));
  }

  async function enviar() {
    const a = ajustes.get(participanteId);
    if (!a || a.enviando) return;
    a.enviando = true; mostrar();
    try {
      await rpc('ajustar_vida_unica', { p_id: participanteId, p_delta: a.delta, p_chave: a.chave });
      ajustes.delete(participanteId); valor.value = '';
    } catch (e) {
      a.enviando = false;
      // Se uma tentativa anterior ficou sem resposta, outro erro (sessão vencida, por
      // exemplo) não prova que ela não foi aplicada: a chave é mantida.
      if (e instanceof ErroDeRede) a.incerto = true;
      else { if (!a.incerto) ajustes.delete(participanteId); throw e; }
    } finally { mostrar(); }
  }

  const aplicar = async (sinal) => {
    if (ajustes.has(participanteId)) throw new Error('Há um ajuste sem confirmação. Use "Tentar de novo" ou "Descartar".');
    const n = Number(valor.value);
    if (!Number.isInteger(n) || n <= 0) throw new Error('Informe um número inteiro maior que zero.');
    ajustes.set(participanteId, { delta: sinal * n, chave: crypto.randomUUID(), enviando: false });
    await enviar();
  };

  mostrar();
  return { valor, situacao, aplicar };
}

function cartaoParticipante(p) {
  const imagem = miniatura('mini');
  const titulo = h('strong');
  const info = h('div');
  const descricao = h('div', { className: 'suave' });
  const el = h('div', { className: 'cartao participante' },
    h('div', { className: 'linha' }, imagem.el, h('div', {}, titulo, info, descricao)));
  let iniciativa, condicoes;
  {
    iniciativa = campo({ rotulo: 'Iniciativa', valor: p.iniciativa?.toString() ?? '', props: { inputMode: 'numeric' }, confirmar: true,
      salvar: async (b, n) => {
        const num = (t) => (t.trim() === '' ? null : Number(t));
        if (num(n) !== null && !Number.isInteger(num(n))) throw new Error('Use um número inteiro.');
        const texto = (v) => v?.toString() ?? '';
        try { return texto(await salvarCampo('participantes', { id: p.id }, 'iniciativa', num(b), num(n))); }
        catch (e) { throw e instanceof Conflito ? new Conflito(texto(e.atual)) : e; }
      } });
    condicoes = campo({ rotulo: 'Condições e efeitos', valor: p.condicoes, confirmar: true,
      salvar: (b, n) => salvarCampo('participantes', { id: p.id }, 'condicoes', b, n.trim()) });
    const vida = controleVida(p.id);
    el.append(h('div', { className: 'linha' }, iniciativa.el, condicoes.el),
      h('div', { className: 'linha' }, vida.valor, botao('Dano', () => vida.aplicar(-1)), botao('Cura', () => vida.aplicar(1)),
        botao('Remover', async () => { if (confirm('Remover do combate?')) await rpc('remover_participante', { p_id: p.id }); }, { className: 'perigo' })),
      vida.situacao);
  }
  return {
    el,
    atualizar(n) {
      titulo.textContent = n.nome;
      el.classList.toggle('da-vez', n.vez === true);
      info.textContent = `Vida ${n.vida_atual}/${n.vida_max}` + (n.vigor_max ? ` · Vigor ${n.vigor_atual}/${n.vigor_max}` : '');
      descricao.textContent = n.descricao;
      imagem.mostrar(n.imagem_id);
      iniciativa?.atualizar(n.iniciativa?.toString() ?? '');
      condicoes?.atualizar(n.condicoes);
    },
  };
}

export function abaCombate(perfil) {
  const ehMestre = perfil.papel === 'mestre';
  const rolagens = painelRolagens(ehMestre);
  const cena = painelCena(perfil);
  const monstros = ehMestre ? painelMonstros() : null;

  // ----- painel do mestre (a batalha em si fica toda na tela) -----
  const encerrar = ehMestre ? painelEncerrar() : null;
  const participantes = h('div');
  const eventos = h('ul', { className: 'historico' });
  const addSel = h('select', { 'aria-label': 'Adicionar participante' });
  const anotacao = h('input', { placeholder: 'Acontecimento relevante', maxLength: 1200 });
  let combateId = null, listarP = null;
  const ativo = ehMestre ? h('details', {}, h('summary', {}, 'Painel do mestre: vida, condições, participantes e encerramento'),
    participantes,
    h('div', { className: 'linha' }, addSel, botao('Adicionar ao combate', async () => {
      const [tipo, id] = addSel.value.split(':');
      if (!id) throw new Error('Nada para adicionar.');
      await rpc('adicionar_participante', { p_combate: combateId,
        p_personagem: tipo === 'p' ? id : null, p_monstro: tipo === 'm' ? id : null });
    })),
    h('div', { className: 'linha' }, anotacao, botao('Registrar', async () => {
      if (!anotacao.value.trim()) throw new Error('Escreva o acontecimento.');
      await exec(db.from('eventos_combate').insert({ combate_id: combateId, texto: anotacao.value.trim() }));
      anotacao.value = ''; atualizar();
    })),
    encerrar.el) : null;
  const registro = h('details', {}, h('summary', {}, 'Acontecimentos'), eventos);

  // ----- iniciar -----
  const nomeCombate = h('input', { placeholder: 'Nome do combate', maxLength: 80 });
  const escolhas = h('div', { className: 'grade' });
  const novos = new Map(); // sprite escolhido na preparação, por "p:id" ou "m:id"
  let nomes = new Map();

  // Botão com a miniatura do sprite de quem vai lutar; tocar troca.
  function botaoSprite(chave, nome, lado) {
    const img = h('img', { alt: '' });
    pintarSprite(img, novos.get(chave) ?? cena.spriteDe(nome, lado), lado);
    return h('button', { type: 'button', className: 'mini-sprite', title: 'Trocar sprite', 'aria-label': `Sprite de ${nome}`, onclick: async () => {
      const dados = await cena.escolherSprite(lado);
      if (dados) { novos.set(chave, dados); pintarSprite(img, dados, lado); }
    } }, img);
  }

  const busca = h('input', { type: 'search', placeholder: 'Buscar lutador pelo nome', 'aria-label': 'Buscar lutador' });
  // Esconde quem não bate com a busca, sem perder quem já foi marcado.
  function filtrar() {
    for (const cartao of escolhas.children) {
      const e = cartao.querySelector('[data-tipo]');
      const marcado = e.type === 'checkbox' ? e.checked : Number(e.value) > 0;
      cartao.hidden = !marcado && !simples(cartao.textContent).includes(simples(busca.value));
    }
  }
  busca.oninput = filtrar;

  const iniciar = h('section', {}, h('h2', {}, 'Preparar a batalha'), nomeCombate,
    h('p', { className: 'suave' }, `Até ${LIMITE.jogador} jogadores e ${LIMITE.inimigo} inimigos. Toque no desenho para trocar o sprite.`), busca, escolhas,
    botao('⚔ Começar batalha', async () => {
      const marcados = [...escolhas.querySelectorAll('[data-tipo]')];
      const personagens = marcados.filter((e) => e.dataset.tipo === 'p' && e.checked).map((e) => e.value);
      const inimigos = marcados.filter((e) => e.dataset.tipo === 'm')
        .flatMap((e) => Array(Math.min(20, Math.max(0, Number(e.value) || 0))).fill(e.dataset.id));
      if (personagens.length > LIMITE.jogador) throw new Error(`Escolha no máximo ${LIMITE.jogador} jogadores.`);
      if (inimigos.length > LIMITE.inimigo) throw new Error(`Escolha no máximo ${LIMITE.inimigo} inimigos.`);
      // Sprites antes do combate: assim a tela já abre com os desenhos certos.
      for (const id of personagens) if (novos.has('p:' + id)) await cena.definirSprite(nomes.get('p:' + id), 'jogador', novos.get('p:' + id));
      for (const id of new Set(inimigos)) {
        const base = nomes.get('m:' + id), qtd = inimigos.filter((x) => x === id).length;
        const dados = novos.get('m:' + id) ?? cena.spriteDe(base, 'inimigo');
        // O banco numera as cópias: "Pirata", "Pirata 2", …
        for (let n = 1; n <= qtd; n++) await cena.definirSprite(n === 1 ? base : `${base} ${n}`, 'inimigo', dados);
      }
      await rpc('iniciar_combate', { p_nome: nomeCombate.value.trim() || 'Combate', p_personagens: personagens, p_monstros: inimigos });
      nomeCombate.value = ''; novos.clear(); escolhas.dataset.ass = '';
    }));
  const semCombate = h('p', {}, 'Nenhum combate em andamento.');

  // ----- histórico -----
  const antigos = h('div');
  const passado = h('details', {}, h('summary', {}, 'Combates encerrados'), antigos);
  const listarAntigos = lista(antigos);
  const cartaoAntigo = (c) => {
    const corpo = h('div');
    const d = h('details', { className: 'cartao' }, h('summary', {}, `${c.nome} — ${quando(c.encerrado_em)}`), corpo);
    d.addEventListener('toggle', async () => {
      if (!d.open) return;
      try {
        const [ps, evs] = await Promise.all([
          exec(db.from('participantes').select('*').eq('combate_id', c.id)),
          exec(db.from('eventos_combate').select('*').eq('combate_id', c.id).order('id')),
        ]);
        corpo.replaceChildren(h('h3', {}, 'Participantes'),
          h('ul', {}, ordenar(ps).map((p) => h('li', {}, `${p.nome}: vida ${p.vida_atual}/${p.vida_max}, iniciativa ${p.iniciativa ?? '—'}${p.condicoes ? ', ' + p.condicoes : ''}`))),
          h('h3', {}, 'Acontecimentos'),
          h('ul', { className: 'historico' }, evs.map((e) => h('li', { className: classeEvento(e.texto) }, e.texto + ' ', h('span', { className: 'suave' }, quando(e.criado_em))))));
      } catch (e) { corpo.textContent = 'Não foi possível carregar: ' + e.message; }
    });
    return { el: d, atualizar() {} };
  };

  const dados = h('details', {}, h('summary', {}, 'Rolar dados'), rolagens.el);
  const el = h('div', { className: 'batalha' }, cena.el, semCombate, ehMestre ? iniciar : null, ativo,
    ehMestre ? h('details', {}, h('summary', {}, 'Cenário e sprites'), cena.ajustes) : null,
    monstros?.el, registro, dados, passado);
  let assinaturaEventos = '';

  async function renderizar() {
    await cena.renderizar();
    const [combates, listaMonstros, personagens] = await Promise.all([
      exec(db.from('combates').select('*').order('iniciado_em', { ascending: false })),
      ehMestre ? exec(db.from('monstros').select('*').order('nome')) : [],
      ehMestre ? exec(db.from('personagens').select('id,nome').order('nome')) : [],
    ]);
    const atual = combates.find((c) => c.status === 'ativo');
    if (ativo) ativo.hidden = !atual;
    registro.hidden = !atual;
    semCombate.hidden = Boolean(atual);
    iniciar.hidden = Boolean(atual);
    if ((atual?.id || null) !== combateId) {
      combateId = atual?.id || null;
      participantes.replaceChildren(); eventos.replaceChildren(); assinaturaEventos = '';
      listarP = lista(participantes);
    }
    listarAntigos(combates.filter((c) => c.status === 'encerrado'), (c) => c.id, cartaoAntigo);

    let presentes = [];
    if (atual) {
      const [ps, evs] = await Promise.all([
        exec(db.from('participantes').select('*').eq('combate_id', atual.id)),
        exec(db.from('eventos_combate').select('*').eq('combate_id', atual.id).order('id', { ascending: false }).limit(200)),
      ]);
      presentes = ps;
      if (ehMestre) listarP(ordenar(ps).map((p) => ({ ...p, vez: p.id === atual.vez })), (p) => p.id, cartaoParticipante);
      await encerrar?.renderizar(atual, ordenar(ps));
      await cena.combate(atual, ordenar(ps), evs);
      const nova = `${evs.length}:${evs[0]?.id}`;
      if (nova !== assinaturaEventos) {
        assinaturaEventos = nova;
        eventos.replaceChildren(...evs.map((e) => h('li', { className: classeEvento(e.texto) }, e.texto + ' ', h('span', { className: 'suave' }, quando(e.criado_em)))));
      }
    }
    if (!atual) await cena.combate(null);
    monstros?.renderizar(listaMonstros, atual, presentes, personagens);
    if (ehMestre) {
      const fora = personagens.filter((p) => !presentes.some((x) => x.personagem_id === p.id));
      const ops = [...fora.map((p) => [`p:${p.id}`, p.nome]), ...listaMonstros.map((m) => [`m:${m.id}`, `Monstro: ${m.nome}`])];
      if (addSel.dataset.ass !== JSON.stringify(ops)) {
        const v = addSel.value;
        addSel.replaceChildren(...ops.map(([value, t]) => h('option', { value }, t)));
        addSel.dataset.ass = JSON.stringify(ops);
        if (ops.some(([o]) => o === v)) addSel.value = v;
      }
      nomes = new Map([...personagens.map((p) => ['p:' + p.id, p.nome]), ...listaMonstros.map((m) => ['m:' + m.id, m.nome])]);
      const ass = JSON.stringify([personagens, listaMonstros.map((m) => [m.id, m.nome]),
        [...personagens, ...listaMonstros].map((x) => cena.spriteDe(x.nome, 'jogador').slice(-32))]);
      if (!atual && escolhas.dataset.ass !== ass && !escolhas.contains(document.activeElement)) {
        const antes = new Map([...escolhas.querySelectorAll('[data-tipo]')].map((e) => [e.dataset.id || e.value, e.type === 'checkbox' ? e.checked : e.value]));
        escolhas.dataset.ass = ass;
        escolhas.replaceChildren(
          ...personagens.map((p, i) => h('div', { className: 'lutar' }, botaoSprite('p:' + p.id, p.nome, 'jogador'),
            h('label', { className: 'marcar' }, h('input', { type: 'checkbox', value: p.id, checked: antes.get(p.id) ?? i < LIMITE.jogador, 'data-tipo': 'p' }), p.nome))),
          ...listaMonstros.map((m) => h('div', { className: 'lutar' }, botaoSprite('m:' + m.id, m.nome, 'inimigo'),
            h('label', { className: 'campo' }, h('span', {}, `${m.nome} (quantidade)`),
              h('input', { type: 'number', min: 0, max: LIMITE.inimigo, value: antes.get(m.id) ?? 0, 'data-tipo': 'm', 'data-id': m.id })))));
        filtrar();
      }
    }
    await rolagens.renderizar();
  }
  return { el, renderizar };
}
