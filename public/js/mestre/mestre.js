// Aba Mestre: sessão, capítulos, diário e pedido para a IA. O banco só libera ao mestre.
import { db, exec } from '../core/supabase.js';
import { h, botao, lista, quando } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo } from '../core/registro.js';
import { atualizar } from '../core/sync.js';
import { resumoVantagens } from './vantagens-resumo.js';
import { painelHp, painelDano } from './hp.js';
import { lerCapitulo, montarPedido, PEDIDOS, FORMATO } from './texto.js';

const COMPLICACOES = ['Um reforço inimigo chega.', 'O chão ou o convés começa a ceder.', 'Um refém aparece no meio da ação.',
  'A maré sobe: cuidado, usuários de fruta!', 'Alguém reconhece um dos personagens.', 'Começa uma tempestade.',
  'O inimigo tenta negociar.', 'Um inocente está no caminho.', 'Algo importante é roubado na confusão.', 'A Marinha aparece.'];
const ESTADOS = { rascunho: 'rascunho', andamento: 'em andamento', concluido: 'concluído' };

/** Guarda o que está sendo digitado, caso a página seja recarregada. */
function rascunho(chave, entrada) {
  try { entrada.value = sessionStorage.getItem(chave) || ''; } catch { /* sem armazenamento */ }
  const guardar = () => { try { sessionStorage.setItem(chave, entrada.value); } catch { /* idem */ } };
  entrada.addEventListener('input', guardar);
  return { limpar() { entrada.value = ''; guardar(); } };
}

const bloco = (titulo, texto) => (texto ? [h('p', { className: 'suave' }, titulo), h('p', { className: 'pre' }, texto)] : null);
const gravar = async (consulta) => { await exec(consulta); atualizar(); };

export function abaMestre() {
  const resumo = resumoVantagens();
  let capitulos = [], notas = [], grupo = [], memoria = '';
  let aberto = null; // id do capítulo aberto para edição

  // ----- sessão -----
  const leitura = h('div');
  let assLeitura = '';
  function mostrarCapitulo(c) {
    const ass = JSON.stringify(c ? [c.id, c.titulo, c.texto, c.cenas_feitas] : null);
    if (ass === assLeitura) return;
    assLeitura = ass;
    if (!c) { leitura.replaceChildren(h('p', { className: 'suave' }, 'Nenhum capítulo em andamento. Salve um em Capítulos e toque em "Narrar este".')); return; }
    const l = lerCapitulo(c.texto);
    const segredos = (titulo, texto) => (texto ? h('details', {}, h('summary', {}, titulo), h('p', { className: 'pre' }, texto)) : null);
    leitura.replaceChildren(...[h('h3', {}, c.titulo),
      l.reconhecido ? bloco('Antes de começar', l.antes) : h('p', { className: 'pre' }, c.texto),
      bloco('Ler em voz alta', l.ler),
      l.cenas.length ? h('p', { className: 'suave' }, 'Cenas (marque o que já aconteceu)') : null,
      l.cenas.map((cena) => {
        const caixa = h('input', { type: 'checkbox', checked: c.cenas_feitas.includes(cena) });
        caixa.addEventListener('change', async () => {
          caixa.disabled = true;
          try { await gravar(db.rpc('marcar_cena', { p_id: c.id, p_cena: cena, p_feita: caixa.checked })); }
          catch (e) { caixa.checked = !caixa.checked; alert(e.message); }
          finally { caixa.disabled = false; }
        });
        return h('label', { className: 'marcar m-item' }, caixa, h('span', {}, cena));
      }),
      bloco('NPCs', l.npcs), bloco('Inimigos', l.inimigos),
      segredos('Segredo do mestre', l.segredo), segredos('Se o grupo travar', l.travar),
      botao('Concluir capítulo', async () => {
        if (!confirm('Marcar este capítulo como concluído?')) return;
        await gravar(db.from('mestre_capitulos').update({ estado: 'concluido' }).eq('id', c.id));
      })].flat(2).filter(Boolean));
  }

  const nota = h('textarea', { maxLength: 6000, placeholder: 'O que aconteceu agora?', 'aria-label': 'Anotação da sessão' });
  const guardaNota = rascunho('mestre-nota', nota);
  const botoesNota = ['Fato', 'NPC', 'Pista', 'Decisão', 'Ponta solta', 'Resumo'].map((tipo) => botao('+ ' + tipo, async () => {
    const texto = nota.value.trim();
    if (!texto) throw new Error('Escreva a anotação primeiro.');
    await exec(db.from('mestre_notas').insert({ tipo, texto }));
    guardaNota.limpar(); atualizar();
  }));
  const ultimas = h('div', { className: 'historico' });

  const dado = h('p', { className: 'm-dado', role: 'status' }, '—');
  const complicacao = h('p', { role: 'status' });
  const cola = h('section', {}, h('h2', {}, 'Cola do mestre'),
    h('p', { className: 'suave' }, 'Dificuldade (D10 + bônus)'),
    h('p', { className: 'pre' }, 'Muito fácil 6 · Fácil 8\nMédia 11 · Difícil 14\nMuito difícil 17 · Lendária 20'),
    h('p', { className: 'pre' }, '10 natural sempre acerta.\n1 natural sempre falha.'),
    h('p', { className: 'pre' }, 'Defender: −3 dano (−5 com 8+), +2 Vigor (1x por rodada).\nDesviar com 8+: contra-ataca.'),
    botao('Rolar D10 secreto', async () => {
      const r = await exec(db.rpc('rolar', { p_dado: 10, p_quantidade: 1, p_modificador: 0, p_privada: true }));
      dado.textContent = r.total; atualizar();
    }), dado,
    botao('Sortear complicação', () => { complicacao.textContent = COMPLICACOES[Math.floor(Math.random() * COMPLICACOES.length)]; }),
    complicacao);

  const sessao = h('div', { className: 'm-grade' },
    h('section', {}, h('h2', {}, 'Capítulo atual'), leitura),
    h('section', {}, h('h2', {}, 'Registro da sessão'), nota, h('div', { className: 'linha' }, botoesNota), ultimas),
    cola, painelHp(), painelDano());

  // ----- capítulos -----
  const itensCap = h('div');
  const listarCap = lista(itensCap);
  const editor = h('div');
  let camposCap = null, editando = null;
  const titulo = h('input', { maxLength: 120, placeholder: 'Título (opcional se o texto tiver "Título:")', 'aria-label': 'Título do capítulo' });
  const corpo = h('textarea', { maxLength: 40000, className: 'm-grande', placeholder: 'Cole aqui o texto que a IA criou.', 'aria-label': 'Texto do capítulo' });
  const guardaTitulo = rascunho('mestre-titulo', titulo);
  const guardaCorpo = rascunho('mestre-corpo', corpo);
  const capsEl = h('div', { className: 'm-duas' },
    h('section', {}, h('h2', {}, 'Capítulos'), itensCap),
    h('div', {}, editor,
      h('section', {}, h('h2', {}, 'Colar capítulo novo'), titulo, corpo,
        botao('Salvar capítulo', async () => {
          if (!corpo.value.trim()) throw new Error('Cole o texto do capítulo.');
          const nome = (titulo.value.trim() || lerCapitulo(corpo.value).titulo || `Capítulo ${capitulos.length + 1}`).slice(0, 120);
          await exec(db.from('mestre_capitulos').insert({ titulo: nome, texto: corpo.value }));
          guardaTitulo.limpar(); guardaCorpo.limpar(); atualizar();
        }))));

  function mostrarEditor() {
    const c = capitulos.find((x) => x.id === aberto);
    if (!c) { editor.replaceChildren(); editando = null; return; }
    if (editando !== c.id) {
      editando = c.id;
      const salvar = (coluna) => (b, n) => salvarCampo('mestre_capitulos', { id: c.id }, coluna, b, n);
      camposCap = {
        titulo: campo({ rotulo: 'Título', valor: c.titulo, salvar: salvar('titulo'), props: { maxLength: 120 } }),
        texto: campo({ rotulo: 'Texto', tipo: 'textarea', valor: c.texto, salvar: salvar('texto'), props: { maxLength: 40000, className: 'm-grande' } }),
      };
      editor.replaceChildren(h('section', {}, h('h2', {}, 'Editar capítulo'), camposCap.titulo.el, camposCap.texto.el,
        h('div', { className: 'linha' },
          botao('Fechar', () => { aberto = null; mostrarEditor(); }),
          botao('Apagar', async () => {
            if (!confirm('Apagar este capítulo? Não dá para desfazer.')) return;
            await exec(db.from('mestre_capitulos').delete().eq('id', c.id));
            aberto = null; atualizar();
          }, { className: 'perigo' }))));
    } else { camposCap.titulo.atualizar(c.titulo); camposCap.texto.atualizar(c.texto); }
  }

  const cartaoCap = (c0) => {
    const nome = h('strong'), info = h('div', { className: 'suave' });
    return {
      el: h('div', { className: 'cartao' }, nome, info, h('div', { className: 'linha' },
        botao('Narrar este', async () => { await gravar(db.rpc('abrir_capitulo', { p_id: c0.id })); abrir(0); }),
        botao('Editar', () => { aberto = c0.id; mostrarEditor(); }))),
      atualizar(c) { nome.textContent = c.titulo; info.textContent = ESTADOS[c.estado]; },
    };
  };

  // ----- diário -----
  const caixaMemoria = h('div');
  let campoMemoria = null;
  const itensNotas = h('div');
  const listarNotas = lista(itensNotas);
  const itensPontas = h('div');
  const listarPontas = lista(itensPontas);
  const apagarNota = (id) => botao('Apagar', async () => {
    if (!confirm('Apagar esta anotação?')) return;
    await gravar(db.from('mestre_notas').delete().eq('id', id));
  }, { className: 'perigo' });
  const cartaoNota = (n) => ({
    el: h('div', { className: 'cartao' }, h('span', { className: 'suave' }, `${n.tipo} · ${quando(n.criado_em)}`),
      h('div', { className: 'pre' }, n.texto), apagarNota(n.id)),
    atualizar() {},
  });
  const cartaoPonta = (p0) => {
    const caixa = h('input', { type: 'checkbox' });
    caixa.addEventListener('change', async () => {
      try { await gravar(db.from('mestre_notas').update({ resolvida: caixa.checked }).eq('id', p0.id)); }
      catch (e) { caixa.checked = !caixa.checked; alert(e.message); }
    });
    return { el: h('label', { className: 'marcar m-item' }, caixa, h('span', {}, p0.texto)),
      atualizar(p) { caixa.checked = p.resolvida; } };
  };
  const diario = h('div', { className: 'm-duas inverso' },
    h('div', {},
      h('section', {}, h('h2', {}, 'Memória da campanha'),
        h('p', { className: 'suave' }, 'Mundo, tom, vilões e história até aqui. Vai junto em todo pedido para a IA.'), caixaMemoria),
      h('section', {}, h('h2', {}, 'Diário'), itensNotas)),
    h('section', {}, h('h2', {}, 'Pontas soltas (marque as resolvidas)'), itensPontas));

  // ----- pedido para a IA -----
  const tipo = h('select', { 'aria-label': 'O que você precisa' }, Object.keys(PEDIDOS).map((n) => h('option', { value: n }, n)));
  const extra = h('textarea', { maxLength: 2000, placeholder: 'Algo a mais? Ex.: quero uma luta no porto', 'aria-label': 'Complemento do pedido' });
  const pedido = h('textarea', { readOnly: true, className: 'm-grande', 'aria-label': 'Pedido para a IA' });
  const aviso = h('p', { className: 'suave', role: 'status' });
  function montar() {
    const texto = montarPedido({ tipo: tipo.value, extra: extra.value, memoria, grupo, notas,
      capitulo: capitulos.find((c) => c.estado === 'andamento') || null });
    if (pedido.value !== texto) { pedido.value = texto; aviso.textContent = ''; }
  }
  tipo.addEventListener('change', montar);
  extra.addEventListener('input', montar);
  const ia = h('div', { className: 'm-duas' },
    h('section', {}, h('h2', {}, 'O que você precisa?'), tipo, extra,
      h('details', {}, h('summary', {}, 'Formato que o site entende'), h('p', { className: 'pre' }, FORMATO))),
    h('section', {}, h('h2', {}, 'Pedido pronto para copiar'), pedido,
      botao('Copiar pedido', async () => {
        montar();
        try { await navigator.clipboard.writeText(pedido.value); aviso.textContent = 'Copiado. Cole na conversa com a IA.'; }
        catch { pedido.select(); aviso.textContent = 'Não consegui copiar sozinho: o texto está selecionado, aperte Ctrl+C.'; }
      }), aviso));

  // ----- sub-abas -----
  const paineis = [['Sessão', sessao], ['Capítulos', capsEl], ['Diário', diario], ['Ajuda da IA', ia]];
  const botoes = paineis.map(([nome], i) => h('button', { type: 'button', role: 'tab', onclick: () => abrir(i) }, nome));
  function abrir(i) {
    paineis.forEach(([, p], j) => { p.hidden = i !== j; botoes[j].setAttribute('aria-selected', String(i === j)); });
    try { sessionStorage.setItem('aba-mestre', i); } catch { /* idem */ }
  }
  let inicial = 0;
  try { inicial = Number(sessionStorage.getItem('aba-mestre')) || 0; } catch { /* idem */ }
  abrir(paineis[inicial] ? inicial : 0);
  const el = h('div', { className: 'mestre' }, h('div', { className: 'abas', role: 'tablist' }, botoes), paineis.map(([, p]) => p), resumo.el);

  return {
    el,
    async renderizar() {
      await resumo.renderizar();
      const [mem, caps, ns, ps] = await Promise.all([
        exec(db.from('mestre_memoria').select('texto').eq('id', 1).single()),
        exec(db.from('mestre_capitulos').select('*').order('id', { ascending: false })),
        exec(db.from('mestre_notas').select('*').order('id', { ascending: false }).limit(500)),
        exec(db.from('personagens').select('nome,raca,classe,nivel').order('nome')),
      ]);
      memoria = mem.texto; capitulos = caps; notas = [...ns].reverse(); grupo = ps;
      if (!campoMemoria) {
        campoMemoria = campo({ rotulo: 'Texto fixo', tipo: 'textarea', valor: memoria, props: { maxLength: 20000, className: 'm-grande' },
          salvar: (b, n) => salvarCampo('mestre_memoria', { id: 1 }, 'texto', b, n) });
        caixaMemoria.append(campoMemoria.el);
      } else campoMemoria.atualizar(memoria);
      mostrarCapitulo(caps.find((c) => c.estado === 'andamento'));
      ultimas.replaceChildren(...ns.slice(0, 8).map((n) => h('div', { className: 'cartao' },
        h('span', { className: 'suave' }, n.tipo), h('div', { className: 'pre' }, n.texto))));
      listarCap(caps, (c) => c.id, cartaoCap);
      mostrarEditor();
      listarNotas(ns.filter((n) => n.tipo !== 'Ponta solta'), (n) => n.id, cartaoNota);
      listarPontas(ns.filter((n) => n.tipo === 'Ponta solta'), (n) => n.id, cartaoPonta);
      montar();
    },
  };
}
