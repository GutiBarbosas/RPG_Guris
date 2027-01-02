import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { miniatura } from '../core/imagens.js';
import { ICONES } from './icones.js';

const VAGAS = [['Arma', 'arma'], ['2ª arma', 'arma'], ['Armadura', 'armadura'], ['Anel 1', 'anel'], ['Anel 2', 'anel'], ['Colar', 'colar'], ['Acessório', 'acessorio'], ['2º acessório', 'acessorio']];
const NOMES = { pv: 'PV', vigor: 'Vigor', def: 'DEF', acerto: 'ataque', dano: 'dano', iniciativa: 'iniciativa', cura: 'cura', reducao: 'redução' };
const RAR = { comum: 'Comum', incomum: 'Incomum', raro: 'Raro', lendario: 'Lendário' };
const GRAU = { comum: [0, 0, 0], incomum: [1, 0, 3], raro: [2, 0, 5], lendario: [3, 1, 9] }; // dano, ataque, nível
const TIPOS = { arma: 'Arma', armadura: 'Armadura', anel: 'Anel', colar: 'Colar', acessorio: 'Acessório', consumivel: 'Consumível' };
const icone = (e) => e?.icone || ICONES[e?.id?.replace(/_g\d$/, '')] || ICONES.outro;
const bonusTexto = (b) => Object.entries(b ?? {}).filter(([k]) => NOMES[k]).map(([k, v]) => `+${v} ${NOMES[k]}`).join(', ');
const opcoes = (s, pares) => s.replaceChildren(...pares.map(([v, t]) => h('option', { value: v }, t)));
const mudar = async (id, dados) => { await exec(db.from('itens').update(dados).eq('id', id)); atualizar(); };

export function inventario(personagemId, ehMestre) {
  let itens = [], cat = [], editavel = false, nivel = 1, duas = false, marcado = null, assinatura = '';
  const retrato = miniatura('retrato');
  const boneco = h('div', { className: 'inv-boneco' }, retrato.el);
  const nums = h('div', { className: 'inv-nums' });
  const mochila = h('div', { className: 'inv-grade' });
  const info = h('div', { className: 'inv-info' });

  const def = (i) => cat.find((e) => e.id === i.equipamento_id);
  const preso = (i) => !i.sem_requisito && (def(i)?.requisitos?.nivel ?? 0) > nivel;
  const equipavel = (i) => VAGAS.some((v) => v[1] === def(i)?.espaco);

  async function equipar(item, vaga, ocupante) {
    if (Number(vaga) === 1 && !duas) throw new Error('A 2ª arma exige a vantagem Duas mãos.');
    if (preso(item)) throw new Error(`Exige nível ${def(item).requisitos.nivel}.`);
    if (ocupante && ocupante.id !== item.id) await exec(db.from('itens').update({ equipado: false }).eq('id', ocupante.id));
    await mudar(item.id, { equipado: true });
  }

  /** Distribui os equipados nas vagas do seu tipo. */
  function ocupacao() {
    const fila = itens.filter((i) => i.equipado && equipavel(i));
    const vagas = VAGAS.map(() => null);
    // Itens sorteados ficam na 2ª vaga do tipo; os demais, na primeira livre.
    for (const i of fila.sort((a, b) => !!def(a).sorteio - !!def(b).sorteio)) {
      const livres = VAGAS.map((v, n) => n).filter((n) => !vagas[n] && VAGAS[n][1] === def(i).espaco);
      const n = def(i).sorteio ? livres.at(-1) : livres[0];
      if (n !== undefined) vagas[n] = i;
    }
    return vagas;
  }

  function peca(item) {
    const e = def(item);
    const b = h('button', { type: 'button', className: 'inv-item', title: item.nome }, h('img', { src: icone(e), alt: item.nome }),
      preso(item) ? h('i', {}, `nv ${e.requisitos.nivel}`) : null, item.quantidade !== 1 ? h('b', {}, `×${item.quantidade}`) : null);
    b.addEventListener('click', () => { marcado = item.id; info.replaceChildren(); desenhar(); });
    b.addEventListener('pointerdown', (ev) => {
      if (!editavel || !equipavel(item)) return;
      let g = null;
      b.setPointerCapture(ev.pointerId);
      const mover = (m) => {
        if (!g) {
          if (Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 6) return;
          g = h('img', { className: 'inv-fantasma', src: icone(e), alt: '' });
          document.body.append(g);
        }
        g.style.left = `${m.clientX}px`; g.style.top = `${m.clientY}px`;
      };
      const soltar = async (u) => {
        b.removeEventListener('pointermove', mover);
        b.removeEventListener('pointerup', soltar);
        b.removeEventListener('pointercancel', soltar);
        if (!g) return;
        g.remove();
        const alvo = document.elementFromPoint(u.clientX, u.clientY);
        const vaga = alvo?.closest('.inv-vaga');
        try {
          if (vaga && VAGAS[vaga.dataset.vaga][1] === e.espaco) await equipar(item, vaga.dataset.vaga, ocupacao()[vaga.dataset.vaga]);
          else if (alvo && mochila.contains(alvo) && item.equipado) await mudar(item.id, { equipado: false });
        } catch (erro) { alert(erro.message); }
      };
      b.addEventListener('pointermove', mover);
      b.addEventListener('pointerup', soltar);
      b.addEventListener('pointercancel', soltar);
    });
    return b;
  }

  const classe = (base, item) => [base, item ? def(item)?.raridade : '', item && item.id === marcado ? 'sel' : ''].filter(Boolean).join(' ');

  function detalhes() {
    const item = itens.find((i) => i.id === marcado);
    if (!item) { info.replaceChildren(h('p', { className: 'suave' }, 'Arraste um item até uma vaga, ou toque nele para ver os detalhes.')); return; }
    if (info.contains(document.activeElement) && document.activeElement.matches('input')) return;
    const e = def(item), min = e?.requisitos?.nivel;
    const campo = (rotulo, coluna, tipo) => {
      const c = h('input', { type: tipo, value: item[coluna] ?? '', disabled: !editavel });
      c.addEventListener('change', () => mudar(item.id, { [coluna]: tipo === 'number' ? Math.max(0, Number(c.value) || 0) : c.value })
        .catch((x) => alert(x.message)));
      return h('label', {}, rotulo, c);
    };
    const ocupadas = ocupacao();
    const vagas = VAGAS.map((v, n) => n).filter((n) => VAGAS[n][1] === e?.espaco && (n !== 1 || duas));
    const vaga = vagas.find((n) => !ocupadas[n]) ?? vagas[0];
    info.replaceChildren(...[
      h('strong', {}, item.nome),
      e ? h('p', {}, `${TIPOS[e.espaco] ?? e.categoria}, ${RAR[e.raridade].toLowerCase()}${e.dano ? `, dano base ${e.dano}` : ''}. ${bonusTexto(e.bonus) || 'Sem bônus'}.`) : null,
      e?.efeitos ? h('p', { className: 'suave' }, e.efeitos) : null,
      min ? h('p', {}, item.sem_requisito ? 'Requisito retirado pelo mestre.' : `Exige nível ${min}.`) : null,
      e ? null : h('div', { className: 'linha' }, campo('Item', 'nome', 'text'), campo('Descrição', 'descricao', 'text')),
      !e || e.espaco === 'consumivel' ? campo('Quantidade', 'quantidade', 'number') : null,
      h('div', { className: 'linha' },
        editavel && equipavel(item) ? botao(item.equipado ? 'Guardar na mochila' : 'Equipar',
          () => (item.equipado ? mudar(item.id, { equipado: false }) : equipar(item, vaga, ocupadas[vaga])), { disabled: !item.equipado && preso(item) }) : null,
        ehMestre && min ? botao(item.sem_requisito ? 'Recolocar requisito' : 'Retirar requisito', () => mudar(item.id, { sem_requisito: !item.sem_requisito })) : null,
        editavel ? botao('Remover', async () => {
          if (!confirm('Remover este item?')) return;
          await exec(db.from('itens').delete().eq('id', item.id)); atualizar();
        }, { className: 'perigo' }) : null),
    ].filter(Boolean));
  }

  function desenhar() {
    const ocupadas = ocupacao();
    boneco.querySelectorAll('.inv-vaga').forEach((v) => v.remove());
    boneco.append(...VAGAS.map(([rotulo], n) => {
      const i = ocupadas[n];
      const v = h('div', { className: classe(`inv-vaga v${n}`, i) }, i ? peca(i) : n === 1 && !duas ? '2ª arma bloqueada' : rotulo);
      v.dataset.vaga = n;
      return v;
    }));
    const soltos = itens.filter((i) => !ocupadas.includes(i));
    mochila.replaceChildren(...Array.from({ length: Math.max(18, soltos.length) }, (_, k) => h('div', { className: classe('inv-cel', soltos[k]) }, soltos[k] ? peca(soltos[k]) : null)));
    // Entre itens, vale só o maior bônus de cada tipo.
    const tot = {};
    // Exceção: dano e ataque das armas contam à parte e somam.
    const arma = {};
    for (const i of ocupadas.filter((i) => i && !(def(i).set_id && nivel < 2))) for (const [k, v] of Object.entries(def(i).bonus ?? {})) {
      if (def(i).espaco === 'arma' && (k === 'dano' || k === 'acerto')) arma[k] = (arma[k] ?? 0) + v;
      else if (NOMES[k]) tot[k] = Math.max(tot[k] ?? 0, v);
    }
    for (const [k, v] of Object.entries(arma)) tot[k] = (tot[k] ?? 0) + v;
    nums.replaceChildren(...['dano', 'acerto', 'def', 'pv', 'vigor', 'iniciativa', 'reducao', 'cura'].map((k) => h('span', {}, `${NOMES[k]} +${tot[k] ?? 0}`)));
    detalhes();
  }

  const texto = h('input', { placeholder: 'Nome do item', maxLength: 100 });
  const novo = h('div', { className: 'linha' }, texto, botao('Adicionar item simples', async () => {
    if (!texto.value.trim()) throw new Error('Informe o nome do item.');
    await exec(db.from('itens').insert({ personagem_id: personagemId, nome: texto.value.trim(), quantidade: 1 }));
    texto.value = ''; atualizar();
  }));

  // ---------- Mestre: criar item e entregar a esta ficha ----------
  const tipo = h('select', { 'aria-label': 'Tipo' }), raridade = h('select', { 'aria-label': 'Raridade' });
  const modelo = h('select', { 'aria-label': 'Modelo' }), nome = h('input', { maxLength: 80, 'aria-label': 'Nome do item' });
  const previa = h('img', { className: 'inv-previa', alt: 'Ícone do item' }), status = h('div', { className: 'linha' });
  const livre = h('input', { type: 'checkbox' }), png = h('input', { type: 'file', accept: 'image/png' });
  let importado = '';
  opcoes(tipo, Object.entries(TIPOS)); opcoes(raridade, Object.entries(RAR));
  const bases = () => cat.filter((e) => e.espaco === tipo.value && e.id !== 'desarmado' && ICONES[e.id]);
  const base = () => bases().find((e) => e.id === modelo.value);

  function padrao() {
    const e = base();
    if (!e) return;
    const [dano, acerto] = GRAU[raridade.value];
    const v = tipo.value === 'arma' ? { dano, acerto } : e.bonus;
    const campos = tipo.value === 'consumivel' ? ['cura'] : ['dano', 'acerto', 'def', 'pv', 'vigor', 'iniciativa'];
    status.replaceChildren(...campos.map((k) => h('label', {}, k === 'dano' ? 'bônus de dano' : NOMES[k], h('input', { type: 'number', min: 0, max: 20, name: k, value: v?.[k] ?? 0 }))));
    nome.value = `${e.nome} ${RAR[raridade.value].toLowerCase()}`;
    previa.src = importado || icone(e);
  }
  const trocarTipo = () => { opcoes(modelo, bases().map((e) => [e.id, e.nome])); padrao(); };
  tipo.addEventListener('change', trocarTipo);
  modelo.addEventListener('change', () => { importado = ''; png.value = ''; padrao(); });
  raridade.addEventListener('change', padrao);
  png.addEventListener('change', async () => {
    if (!png.files[0]) return;
    try {
      const img = await createImageBitmap(png.files[0]);
      const tela = h('canvas', { width: 64, height: 64 });
      const f = 64 / Math.max(img.width, img.height);
      tela.getContext('2d').drawImage(img, (64 - img.width * f) / 2, (64 - img.height * f) / 2, img.width * f, img.height * f);
      importado = previa.src = tela.toDataURL('image/png');
    } catch { alert('Não consegui ler esse PNG.'); }
  });

  const criar = botao('Criar e entregar', async () => {
    const e = base();
    if (!e || !nome.value.trim()) throw new Error('Escolha o modelo e informe o nome.');
    const bonus = { ...e.bonus };
    for (const c of status.querySelectorAll('input')) {
      if (Number(c.value) > 0) bonus[c.name] = Number(c.value); else delete bonus[c.name];
    }
    const min = tipo.value === 'arma' ? GRAU[raridade.value][2] : 0;
    const requisitos = { ...e.requisitos };
    if (min) requisitos.nivel = min; else delete requisitos.nivel;
    const efeitos = bonusTexto(bonus) ? `${bonusTexto(bonus)}.` : '';
    const eq = await exec(db.from('equipamentos').insert({ nome: nome.value.trim(), categoria: e.categoria, raridade: raridade.value,
      espaco: e.espaco, dano: e.dano, atributo: e.atributo, pericia: e.pericia, fogo: e.fogo, bonus, requisitos, efeitos,
      limitacoes: e.limitacoes, icone: importado || ICONES[e.id] }).select().single());
    try {
      await exec(db.from('itens').insert({ personagem_id: personagemId, nome: eq.nome, equipamento_id: eq.id, descricao: efeitos, sem_requisito: livre.checked }));
    } catch (erro) { await exec(db.from('equipamentos').delete().eq('id', eq.id)); throw erro; }
    atualizar();
  });
  const forja = ehMestre ? h('details', {}, h('summary', {}, 'Mestre: criar item'),
    h('div', { className: 'linha' }, tipo, raridade, modelo, previa), nome, status,
    h('label', {}, livre, ' Sem requisito de nível'), h('label', {}, 'Ou importe um PNG ', png), criar) : null;

  const el = h('section', { className: 'inv' }, h('h2', {}, 'Inventário e equipamentos'),
    h('div', { className: 'inv-colunas' }, h('div', {}, boneco, nums), h('div', {}, mochila, info)), novo, forja);

  return {
    el,
    renderizar(lista, podeEditar, equipamentos, personagem, temDuasMaos) {
      itens = lista; cat = equipamentos; editavel = podeEditar; nivel = personagem.nivel; duas = !!temDuasMaos;
      novo.hidden = !podeEditar;
      retrato.mostrar(personagem.imagem_id);
      if (ehMestre && !modelo.options.length) trocarTipo();
      const nova = JSON.stringify([itens, editavel, nivel, duas, cat.length]);
      if (nova !== assinatura) { assinatura = nova; desenhar(); }
    },
  };
}
