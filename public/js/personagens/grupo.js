// Compartilhar a própria ficha e ver, só para leitura, as fichas do grupo.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';

const ATRIBUTOS = [['forca', 'Força'], ['destreza', 'Destreza'], ['constituicao', 'Constituição'],
  ['inteligencia', 'Inteligência'], ['sabedoria', 'Sabedoria'], ['carisma', 'Carisma']];
const TEXTOS = [['habilidades', 'Anotações de habilidades'], ['pericias', 'Anotações de perícias'], ['historia', 'História'],
  ['descricao', 'Descrição'], ['objetivos', 'Objetivos'], ['sonhos', 'Sonhos'], ['caracteristicas', 'Características pessoais']];

/** Caixa "compartilhar" da ficha aberta. */
export function chaveCompartilhar() {
  const marca = h('input', { type: 'checkbox' });
  const el = h('label', { className: 'marcar', hidden: true }, marca, 'Compartilhar esta ficha com o grupo');
  let id = null;
  marca.addEventListener('change', async () => {
    const ligar = marca.checked;
    marca.disabled = true;
    try {
      if (ligar) await exec(db.from('fichas_compartilhadas').upsert({ personagem_id: id }, { onConflict: 'personagem_id', ignoreDuplicates: true }));
      else await exec(db.from('fichas_compartilhadas').delete().eq('personagem_id', id));
    } catch (e) { marca.checked = !ligar; alert('Não foi possível mudar o compartilhamento: ' + e.message); }
    marca.disabled = false;
    atualizar();
  });
  return {
    el,
    async renderizar(personagemId) {
      id = personagemId;
      if (!id) { el.hidden = true; return; }
      // Sem o SQL 024 a opção fica escondida e o resto da ficha segue normal.
      const { data, error } = await db.from('fichas_compartilhadas').select('personagem_id').eq('personagem_id', id);
      el.hidden = Boolean(error);
      if (!error && !marca.disabled && id === personagemId) marca.checked = data.length > 0;
    },
  };
}

function folha(d) {
  const f = d.ficha;
  const bloco = (titulo, conteudo) => (conteudo ? h('div', {}, h('h3', {}, titulo), conteudo) : null);
  const itens = (l, texto) => (l.length ? h('ul', {}, l.map((x) => h('li', {}, texto(x)))) : null);
  return h('div', { className: 'folha-grupo' },
    h('div', { className: 'folha-topo' }, [d.imagem, d.sprite].filter(Boolean).map((src) => h('img', { src, alt: '' })),
      h('div', {},
        h('h3', {}, f.alcunha ? `${f.nome} “${f.alcunha}”` : f.nome),
        h('p', {}, [`Nível ${f.nivel}`, f.classe, f.raca, d.fruta].filter(Boolean).join(' · ')),
        h('p', {}, `Vida ${f.vida_atual}/${f.vida_max} · Vigor ${f.vigor_atual}/${f.vigor_max} · Defesa ${f.defesa}`),
        h('p', {}, `XP ${f.xp} · Dinheiro ${Number(f.dinheiro).toLocaleString('pt-BR')} · Recompensa ${Number(f.recompensa).toLocaleString('pt-BR')}`))),
    h('p', {}, ATRIBUTOS.map(([k, n]) => `${n} ${f[k]}`).join(' · ')),
    bloco('Técnicas e habilidades', itens(d.tecnicas, (x) => `${x.nome}${x.vigor ? ` (${x.vigor} de Vigor)` : ''}: ${x.descricao}`)),
    bloco('Haki', itens(d.haki, (x) => `${x.nome}, domínio ${x.nivel}`)),
    bloco('Perícias treinadas', itens(d.treinos, (x) => `${x.nome} +${x.grau}`)),
    bloco('Vantagens e desvantagens', itens(d.vantagens, (x) => `${x.desvantagem ? '✘' : '✔'} ${x.nome}: ${x.efeito}`)),
    bloco('Inventário', itens(d.itens, (x) => `${x.nome}${x.quantidade > 1 ? ` ×${x.quantidade}` : ''}${x.equipado ? ' (equipado)' : ''}`)),
    bloco('Outros campos', itens(d.extras, (x) => `${x.nome}: ${x.valor}`)),
    TEXTOS.map(([k, n]) => bloco(n, f[k] ? h('p', { className: 'texto-livre' }, f[k]) : null)));
}

/** Lista das fichas compartilhadas pelos outros. */
export function painelGrupo(perfil) {
  const botoes = h('div', { className: 'linha' });
  const area = h('div');
  const vazio = h('p', { className: 'suave' });
  const resumo = h('summary', {}, 'Fichas do grupo');
  const el = h('details', { className: 'cartao', hidden: true }, resumo, vazio, botoes, area);
  let aberta = null, assLista = '', assFolha = '';

  async function mostrar() {
    const pedida = aberta;
    if (!pedida) { area.replaceChildren(); assFolha = ''; return; }
    const { data, error } = await db.rpc('ver_ficha_compartilhada', { p_id: pedida });
    if (pedida !== aberta) return;
    const nova = JSON.stringify([pedida, data, error?.message]);
    if (nova === assFolha) return;
    assFolha = nova;
    area.replaceChildren(error ? h('p', { className: 'estado erro' }, error.message) : folha(data));
  }

  return {
    el,
    async renderizar(meuId) {
      const { data, error } = await db.rpc('listar_fichas_compartilhadas');
      el.hidden = Boolean(error);
      if (error) return;
      // A própria ficha já está aberta na tela; o mestre usa o seletor para as demais.
      const outras = data.filter((x) => x.id !== meuId);
      resumo.textContent = `Fichas do grupo (${outras.length})`;
      vazio.textContent = outras.length ? 'Toque em um nome para ver. Só leitura.' : 'Ninguém compartilhou a ficha ainda.';
      if (!outras.some((x) => x.id === aberta)) aberta = null;
      const nova = JSON.stringify([outras, aberta]);
      if (nova !== assLista) {
        assLista = nova;
        botoes.replaceChildren(...outras.map((x) => {
          const b = botao(`${x.nome} — ${x.jogador}`, async () => { aberta = aberta === x.id ? null : x.id; atualizar(); });
          b.setAttribute('aria-pressed', String(x.id === aberta));
          return b;
        }));
      }
      await mostrar();
    },
  };
}
