// Aba Personagem.
import { db, exec } from '../core/supabase.js';
import { h, botao, lista } from '../core/dom.js';
import { campo, haPendencias } from '../core/campo.js';
import { salvarCampo, salvarVidaMax } from '../core/registro.js';
import { miniatura, seletorImagem } from '../core/imagens.js';
import { atualizar } from '../core/sync.js';
import { painelAcessos } from '../auth/acessos.js';
import { painelCampos, camposDaFicha } from '../campos-personalizados/campos.js';
import { inventario } from '../inventario/inventario.js';
import { montarLayout } from './layout.js';
import { sistema, carregarCatalogo } from './sistema.js';
import { explicarCampos } from './explicar.js';
import { cartazProcurado, trilhaNiveis, controlesMestre } from './cartaz.js';
import { vantagens } from './vantagens.js';
import { talentos } from './talentos.js';
import { painelRecados } from './recados.js';
import { chaveCompartilhar, painelGrupo } from './grupo.js';
import { painelCatalogo } from '../catalogo/catalogo.js';
import { modificador } from '../regras/regras.js';

// No sistema D10 estes campos são calculados pelo banco e ficam somente leitura.
const CALCULADOS = ['forca', 'destreza', 'constituicao', 'inteligencia', 'sabedoria', 'carisma', 'vida_max', 'defesa', 'nivel', 'xp', 'raca', 'classe'];

const GRUPOS = [
  ['Identidade', [['nome', 'Nome'], ['raca', 'Raça'], ['classe', 'Classe'], ['nivel', 'Nível', 'number'], ['xp', 'XP', 'number']]],
  ['Atributos', [['forca', 'Força', 'number'], ['destreza', 'Destreza', 'number'], ['constituicao', 'Constituição', 'number'],
    ['inteligencia', 'Inteligência', 'number'], ['sabedoria', 'Sabedoria', 'number'], ['carisma', 'Carisma', 'number']]],
  ['Combate e recursos', [['vida_atual', 'Vida atual', 'number'], ['vida_max', 'Vida máxima', 'number'], ['defesa', 'Defesa', 'number'], ['dinheiro', 'Dinheiro', 'number']]],
  ['Habilidades e perícias', [['habilidades', 'Anotações de habilidades', 'textarea'], ['pericias', 'Anotações de perícias', 'textarea']]],
  ['História e descrição', [['historia', 'História', 'textarea'], ['descricao', 'Descrição', 'textarea'],
    ['objetivos', 'Objetivos', 'textarea'], ['sonhos', 'Sonhos', 'textarea'], ['caracteristicas', 'Características pessoais', 'textarea']]],
];
const ROTULOS = Object.fromEntries([...GRUPOS.flatMap(([, c]) => c.map(([k, r]) => [k, r])),
  ['imagem', 'Imagem'], ['inventario', 'Inventário']]);

function painelPermissoes() {
  const corpo = h('div', { className: 'grade' });
  const el = h('details', {}, h('summary', {}, 'Campos da ficha que o jogador pode editar'), corpo);
  const listar = lista(corpo);
  return {
    el,
    renderizar(perms) {
      const ordem = Object.keys(ROTULOS);
      listar([...perms].sort((a, b) => ordem.indexOf(a.campo) - ordem.indexOf(b.campo)), (p) => p.campo, (p) => {
        const c = campo({ rotulo: ROTULOS[p.campo], tipo: 'checkbox', valor: p.jogador_edita,
          salvar: async (_, novo) => {
            const r = await exec(db.from('permissoes_campos').update({ jogador_edita: novo }).eq('campo', p.campo).select().single());
            return r.jogador_edita;
          } });
        return { el: c.el, atualizar: (n) => c.atualizar(n.jogador_edita) };
      });
    },
  };
}

function ficha(id, ehMestre) {
  const imagem = miniatura();
  const enviar = seletorImagem(async (imagemId) => {
    const atual = await exec(db.from('personagens').select('imagem_id').eq('id', id).single());
    await salvarCampo('personagens', { id }, 'imagem_id', atual.imagem_id, imagemId);
    atualizar();
  });
  const campos = {};
  let dados;
  const criarSecoes = (p) => GRUPOS.map(([titulo, cols]) => {
    const grade = h('div', { className: cols[0][2] === 'textarea' ? '' : 'grade' },
      cols.map(([coluna, rotulo, tipo]) => {
        campos[coluna] = campo({ rotulo, tipo, valor: p[coluna], salvar: (b, n) => (coluna === 'vida_max' ? salvarVidaMax('personagens', id, b, n)
          : salvarCampo('personagens', { id }, coluna, b, n)) });
        return campos[coluna].el;
      }));
    return h('section', {}, h('h2', {}, titulo), titulo === 'Identidade' ? enviar : null, grade);
  });
  const extras = camposDaFicha(id, ehMestre);
  const inv = inventario(id, ehMestre);
  const sis = sistema(id, ehMestre);
  const recados = painelRecados(id, ehMestre);
  const mods = {};
  const vant = vantagens(id, ehMestre);
  const tal = talentos(id, ehMestre);
  const el = h('div');
  const cartaz = cartazProcurado(imagem.el);
  const trilha = trilhaNiveis();
  const mestreFicha = ehMestre ? controlesMestre(id) : null;
  let layout;
  return {
    el,
    async renderizar({ personagem, perms, defs, valores, itens, catalogo, recompensas, bonus }) {
      personagem.bonus_mestre = bonus;
      if (!dados) {
        const secoes = criarSecoes(personagem);
        layout = montarLayout({ secoes, campos, extras: extras.el, inventario: inv.el, vantagens: vant.el, talentos: tal.el, sis, ehMestre,
          cartaz: cartaz.el, trilha: trilha.el, mestreFicha: mestreFicha?.el });
        for (const [coluna] of GRUPOS[1][1]) { mods[coluna] = h('strong', { className: 'mod' }); campos[coluna].el.append(mods[coluna]); }
        el.append(layout.el, recados.el);
      }
      dados = personagem;
      const d10 = personagem.sistema === 'd10';
      const pode = (c) => !(d10 && CALCULADOS.includes(c)) && (ehMestre || perms.some((p) => p.campo === c && p.jogador_edita));
      for (const [coluna, m] of Object.entries(mods)) {
        const n = modificador(personagem[coluna]);
        m.textContent = d10 ? `mod ${n >= 0 ? '+' : ''}${n}` : '';
      }
      for (const [coluna, c] of Object.entries(campos)) { c.atualizar(personagem[coluna]); c.travar(!pode(coluna)); }
      layout.atualizar(personagem);
      imagem.mostrar(personagem.imagem_id);
      enviar.hidden = !pode('imagem');
      extras.renderizar(defs, valores);
      const vf = await exec(db.from('vantagens_ficha').select('aprovadas').eq('personagem_id', id)).catch(() => []);
      inv.renderizar(itens, pode('inventario'), catalogo.equipamentos, personagem, vf[0]?.aprovadas?.includes('duas_maos'));
      await tal.renderizar(personagem);
      explicarCampos(campos, personagem, catalogo, itens);
      cartaz.atualizar(personagem, recompensas);
      trilha.atualizar(personagem, catalogo);
      mestreFicha?.atualizar(personagem, bonus);
      const faltas = await sis.renderizar(personagem, catalogo, itens);
      layout.atualizar(personagem);
      const pt = tal.livres();
      layout.faltas(id, [...(pt ? [{ texto: `Gastar talento (${pt} pt)`, acao: tal.abrir }] : []), ...faltas]);
      await vant.renderizar(personagem);
      await recados.renderizar();
    },
  };
}

export function abaPersonagem(perfil) {
  const ehMestre = perfil.papel === 'mestre';
  const el = h('div');
  const acessos = ehMestre ? painelAcessos() : null;
  const permissoes = ehMestre ? painelPermissoes() : null;
  const defsPainel = ehMestre ? painelCampos() : null;
  const seletor = h('select', { 'aria-label': 'Ficha' });
  const dono = h('select', { 'aria-label': 'Quem vai receber a ficha' });
  const area = h('div');
  const vazio = h('p');
  let selecionado = null, atualFicha = null, idFicha = null;

  const criar = botao('Criar ficha', async () => {
    selecionado = await exec(db.rpc('criar_personagem', { p_dono: ehMestre ? dono.value : null }));
    atualizar();
  });
  const apagar = botao('Excluir ficha', async () => {
    if (!confirm('Excluir esta ficha, o inventário, os valores e o Sussurro do Mestre dela? Não há como desfazer.')) return;
    await exec(db.from('personagens').delete().eq('id', idFicha));
    selecionado = null; atualizar();
  }, { className: 'perigo' });
  const compartilhar = chaveCompartilhar();
  const grupo = painelGrupo(perfil);
  const topo = h('div', { className: 'linha' }, ehMestre ? [seletor, dono] : null, criar, ehMestre ? apagar : null, compartilhar.el);

  seletor.addEventListener('change', () => {
    if (haPendencias() && !confirm('Há alterações ainda não salvas nesta ficha. Trocar mesmo assim?')) { seletor.value = idFicha; return; }
    selecionado = seletor.value; atualizar();
  });
  if (ehMestre) el.append(acessos.el, permissoes.el, defsPainel.el, painelCatalogo().el);
  el.append(topo, grupo.el, vazio, area);

  async function renderizar() {
    const [personagens, perms, defs, perfis] = await Promise.all([
      exec(db.from('personagens').select('id,dono_id,nome').order('nome')),
      exec(db.from('permissoes_campos').select('*')),
      exec(db.from('campos_personalizados').select('*').order('criado_em')),
      ehMestre ? exec(db.from('perfis').select('*').order('criado_em')) : [],
    ]);
    if (ehMestre) {
      acessos.renderizar(perfis);
      permissoes.renderizar(perms);
      defsPainel.renderizar(defs);
      const nomes = new Map(perfis.map((p) => [p.id, p.nome]));
      opcoes(seletor, personagens.map((p) => [p.id, `${p.nome} — ${nomes.get(p.dono_id) || '?'}`]));
      const semFicha = perfis.filter((p) => (p.papel === 'jogador' ? p.ativo : p.id === perfil.id) && !personagens.some((c) => c.dono_id === p.id));
      opcoes(dono, semFicha.map((p) => [p.id, p.id === perfil.id ? `${p.nome} (meu personagem)` : p.nome]));
      dono.hidden = criar.hidden = semFicha.length === 0;
      seletor.hidden = apagar.hidden = personagens.length === 0;
    }
    if (!personagens.some((p) => p.id === selecionado)) selecionado = personagens[0]?.id || null;
    if (ehMestre && selecionado) seletor.value = selecionado;
    if (!ehMestre) criar.hidden = personagens.length > 0;
    vazio.textContent = selecionado ? '' : (ehMestre ? 'Nenhuma ficha ainda. Libere um jogador e crie a ficha dele.' : 'Você ainda não tem uma ficha.');
    if (selecionado !== idFicha) { area.replaceChildren(); atualFicha = null; idFicha = selecionado; }
    await compartilhar.renderizar(selecionado);
    await grupo.renderizar(selecionado);
    if (!selecionado) return;
    const [personagem, valores, itens, catalogo, recompensas, bonus] = await Promise.all([
      exec(db.from('personagens').select('*').eq('id', selecionado).maybeSingle()),
      exec(db.from('valores_campos').select('*').eq('personagem_id', selecionado)),
      exec(db.from('itens').select('*').eq('personagem_id', selecionado).order('criado_em')),
      carregarCatalogo(),
      exec(db.from('recompensas').select('*').eq('personagem_id', selecionado).order('id', { ascending: false }).limit(8)),
      exec(db.from('bonus_mestre').select('*').eq('personagem_id', selecionado).order('id')),
    ]);
    if (!personagem || selecionado !== idFicha) return;
    if (!atualFicha) { atualFicha = ficha(selecionado, ehMestre); area.replaceChildren(atualFicha.el); }
    await atualFicha.renderizar({ personagem, perms, defs, valores, itens, catalogo, recompensas, bonus });
  }
  return { el, renderizar };
}

function opcoes(select, pares) {
  const assinatura = JSON.stringify(pares);
  if (select.dataset.ass === assinatura) return;
  const valor = select.value;
  select.replaceChildren(...pares.map(([v, t]) => h('option', { value: v }, t)));
  select.dataset.ass = assinatura;
  if (pares.some(([v]) => v === valor)) select.value = valor;
}
