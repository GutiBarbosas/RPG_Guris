// Cadastro de monstros (somente mestre).
import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { campo } from '../core/campo.js';
import { salvarCampo, salvarVidaMax } from '../core/registro.js';
import { miniatura, seletorImagem } from '../core/imagens.js';
import { atualizar } from '../core/sync.js';
import { painelDado } from '../personagens/dado.js';
import { simples } from '../combates/sprites.js';

const NIVEIS = [['muito_fraco', 'Muito fraco'], ['fraco', 'Fraco'], ['igual', 'Mesmo nível'], ['forte', 'Forte'],
  ['muito_forte', 'Muito forte'], ['impossivel', 'Impossível']];
const GOLPES = [['forte', 'Golpe pesado (+3 de dano)'], ['queimar', 'Golpe em chamas (queimadura)'],
  ['sangrar', 'Corte profundo (sangramento)'], ['envenenar', 'Toque venenoso (envenenamento)'],
  ['atordoar', 'Pancada atordoante (pode resistir)'], ['area', 'Ataque em área (todos, metade do dano)']];
const sinal = (v) => (v < 0 ? `−${-v}` : `+${v}`);

const COLUNAS = [['nome', 'Nome'], ['vida_atual', 'Vida atual', 'number'], ['vida_max', 'Vida máxima', 'number'],
  ['defesa', 'Defesa', 'number'], ['ataque', 'Ataque (anotação)'], ['dano', 'Dano (anotação)'],
  ['bonus_ataque', 'Bônus de ataque D10', 'number'], ['dano_base', 'Dano fixo', 'number'], ['resistencia', 'Resistência/iniciativa', 'number'], ['descricao', 'Descrição (pública no combate)', 'textarea'],
  ['habilidades', 'Habilidades (privado)', 'textarea'], ['observacoes', 'Observações (privado)', 'textarea']];

export function painelMonstros() {
  const corpo = h('div');
  const nome = h('input', { placeholder: 'Nome do novo monstro', maxLength: 80 });
  const resumo = h('summary', {}, 'Monstros');
  const busca = h('input', { type: 'search', placeholder: 'Buscar monstro pelo nome', 'aria-label': 'Buscar monstro' });
  const filtrar = () => {
    for (const c of corpo.children) c.hidden = !simples(c.querySelector('summary')?.textContent).includes(simples(busca.value));
  };
  busca.oninput = filtrar;
  // ----- gerador -----
  let combate = null, participantes = [];
  const nomeGerado = h('input', { placeholder: 'Nome do monstro', maxLength: 80 });
  const jogador = h('select', { 'aria-label': 'Jogador de referência' });
  const forca = h('select', { 'aria-label': 'Força' }, NIVEIS.map(([v, t]) => h('option', { value: v, selected: v === 'igual' }, t)));
  const entrar = h('input', { type: 'checkbox', checked: true });
  const gerador = h('div', { className: 'linha' }, nomeGerado,
    h('label', { className: 'campo' }, h('span', {}, 'Contra quem'), jogador),
    h('label', { className: 'campo' }, h('span', {}, 'Força'), forca),
    h('label', { className: 'marcar' }, entrar, 'Colocar no combate em andamento'),
    botao('Gerar ficha', async () => {
      if (!jogador.value) throw new Error('Crie a ficha de um jogador primeiro.');
      const id = await exec(db.rpc('gerar_monstro', { p_nome: nomeGerado.value, p_personagem: jogador.value, p_nivel: forca.value }));
      if (entrar.checked && combate) await exec(db.rpc('adicionar_participante', { p_combate: combate.id, p_personagem: null, p_monstro: id }));
      nomeGerado.value = ''; atualizar();
    }));
  // ----- encontro contra o grupo -----
  const chefe = h('input', { placeholder: 'Nome do chefe', maxLength: 70 });
  const forcaGrupo = h('select', { 'aria-label': 'Força do encontro' }, NIVEIS.map(([v, t]) => h('option', { value: v, selected: v === 'igual' }, t)));
  const capangas = h('input', { type: 'number', min: 0, max: 6, placeholder: 'Automático' });
  const encontro = h('div', { className: 'linha' }, chefe,
    h('label', { className: 'campo' }, h('span', {}, 'Força'), forcaGrupo),
    h('label', { className: 'campo' }, h('span', {}, 'Capangas'), capangas),
    botao('Montar encontro', async () => {
      await exec(db.rpc('gerar_encontro', { p_nome: chefe.value, p_nivel: forcaGrupo.value,
        p_capangas: capangas.value === '' ? null : Number(capangas.value) }));
      chefe.value = ''; capangas.value = ''; atualizar();
    }));
  const el = h('details', {}, resumo, h('h3', {}, 'Encontro contra o grupo'),
    h('p', { className: 'suave' }, 'Usa quem está no combate. Sem combate, inicia um com todas as fichas D10.'), encontro,
    h('h3', {}, 'Gerar por nível de força'), gerador, busca, corpo, h('div', { className: 'linha' }, nome, botao('Cadastrar monstro', async () => {
    if (!nome.value.trim()) throw new Error('Informe o nome do monstro.');
    await exec(db.from('monstros').insert({ nome: nome.value.trim() }));
    nome.value = ''; atualizar();
  })));
  const listar = lista(corpo);

  const criar = (m) => {
    const imagem = miniatura();
    const cs = COLUNAS.map(([coluna, rotulo, tipo]) => [coluna, campo({ rotulo, tipo, valor: m[coluna],
      salvar: (b, n) => (coluna === 'vida_max' ? salvarVidaMax('monstros', m.id, b, n)
        : salvarCampo('monstros', { id: m.id }, coluna, b, n)) })]);
    const titulo = h('summary', {}, m.nome);
    const enviar = seletorImagem(async (id) => {
      const atual = await exec(db.from('monstros').select('imagem_id').eq('id', m.id).single());
      await salvarCampo('monstros', { id: m.id }, 'imagem_id', atual.imagem_id, id);
      atualizar();
    });
    const remover = botao('Excluir monstro', async () => {
      if (!confirm('Excluir o cadastro? Combates já registrados são mantidos.')) return;
      await exec(db.from('monstros').delete().eq('id', m.id)); atualizar();
    }, { className: 'perigo' });
    // ----- dados da ficha -----
    const secreta = h('input', { type: 'checkbox' });
    let alvoAtaque = null;
    const testes = h('div', { className: 'linha' });
    const ataque = h('div', { className: 'linha' });
    const dado = painelDado(m.id, () => testes, (teste) => (teste === 'atacar'
      ? exec(db.rpc('atacar_com_monstro', alvoAtaque))
      : exec(db.rpc('rolar_monstro', { p_monstro: m.id, p_teste: teste, p_secreta: secreta.checked }))));
    const alvo = h('select', { 'aria-label': 'Alvo do ataque' });
    const golpe = h('select', { 'aria-label': 'Golpe' });
    golpe.addEventListener('change', () => { alvo.hidden = golpe.value === 'area'; });

    const marcas = GOLPES.map(([v, t]) => h('input', { type: 'checkbox', value: v, 'aria-label': t }));
    const golpes = h('details', {}, h('summary', {}, 'Golpes especiais (até 3)'),
      h('div', { className: 'grade' }, GOLPES.map(([, t], i) => h('label', { className: 'marcar' }, marcas[i], t))));
    for (const marca of marcas) marca.addEventListener('change', async () => {
      const escolhidos = marcas.filter((x) => x.checked).map((x) => x.value);
      try {
        if (escolhidos.length > 3) throw new Error('Escolha no máximo 3 golpes.');
        await exec(db.from('monstros').update({ golpes: escolhidos }).eq('id', m.id));
      } catch (e) { marca.checked = !marca.checked; alert(e.message); }
      atualizar();
    });
    let assinatura = '';

    function acoesDeCombate(n) {
      const ator = combate && participantes.find((p) => p.id === combate.vez && p.monstro_id === n.id);
      const alvos = participantes.filter((p) => p.tipo === 'personagem');
      for (const x of marcas) x.checked = (n.golpes || []).includes(x.value);
      const nova = JSON.stringify([n.golpes, n.bonus_ataque, n.resistencia, n.dano_base, ator?.id, combate?.agiu, alvos.map((p) => [p.id, p.nome])]);
      if (nova === assinatura) return;
      assinatura = nova;
      testes.replaceChildren(
        botao(`Teste de ataque ${sinal(n.bonus_ataque)}`, () => dado.rolar('ataque', `${n.nome}: teste de ataque`)),
        botao(`Resistência ${sinal(n.resistencia)}`, () => dado.rolar('resistencia', `${n.nome}: resistência`)),
        botao(`Iniciativa ${sinal(n.resistencia)}`, () => dado.rolar('iniciativa', `${n.nome}: iniciativa`)));
      if (!ator || combate.agiu || !alvos.length) { ataque.replaceChildren(); return; }
      const antes = alvo.value;
      alvo.replaceChildren(...alvos.map((p) => h('option', { value: p.id }, p.nome)));
      if (alvos.some((p) => p.id === antes)) alvo.value = antes;
      const escolhido = golpe.value;
      golpe.replaceChildren(h('option', { value: '' }, 'Ataque básico'),
        ...GOLPES.filter(([v]) => (n.golpes || []).includes(v)).map(([v, t]) => h('option', { value: v }, t)));
      golpe.value = [...golpe.options].some((o) => o.value === escolhido) ? escolhido : '';
      alvo.hidden = golpe.value === 'area';
      ataque.replaceChildren(h('strong', {}, `Vez de ${ator.nome}:`), golpe, alvo,
        botao(`Atacar de verdade (dano base ${n.dano_base})`, () => {
          alvoAtaque = { p_ator: ator.id, p_alvo: alvo.value, p_golpe: golpe.value || null };
          return dado.rolar('atacar', `${ator.nome} ataca`);
        }));
    }
    return {
      el: h('details', { className: 'cartao' }, titulo, imagem.el, testes,
        h('label', { className: 'marcar' }, secreta, 'Teste secreto (jogadores não veem)'), ataque, golpes, enviar, h('div', { className: 'grade' }, cs.map(([, c]) => c.el)), remover),
      atualizar(n) {
        titulo.textContent = `${n.nome} — vida ${n.vida_atual}/${n.vida_max}`;
        cs.forEach(([coluna, c]) => c.atualizar(n[coluna]));
        imagem.mostrar(n.imagem_id);
        acoesDeCombate(n);
      },
    };
  };

  return {
    el,
    renderizar(monstros, atual = null, presentes = [], personagens = []) {
      combate = atual; participantes = presentes;
      const ass = JSON.stringify(personagens);
      if (jogador.dataset.ass !== ass) {
        const antes = jogador.value;
        jogador.replaceChildren(...personagens.map((p) => h('option', { value: p.id }, p.nome)));
        jogador.dataset.ass = ass;
        if (personagens.some((p) => p.id === antes)) jogador.value = antes;
      }
      resumo.textContent = `Monstros (${monstros.length})`;
      listar(monstros, (m) => m.id, criar);
      filtrar();
    },
  };
}
