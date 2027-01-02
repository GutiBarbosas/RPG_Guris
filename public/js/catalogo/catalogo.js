// Mestre: cadastrar Akuma no Mi e equipamentos sem mexer no código.
import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';
import { atualizar } from '../core/sync.js';
import { selecao } from '../personagens/sistema.js';

const NIVEIS = [1, 3, 5, 7, 10, 13, 16, 20];
const REFORCO = { 13: 3, 16: 4, 20: 8 }; // dano extra dos ataques altos, como nas frutas originais
const CONDICOES = [['', 'Sem condição'], ['sangramento', 'Sangramento'], ['envenenamento', 'Envenenamento'], ['queimadura', 'Queimadura'], ['atordoamento', 'Atordoamento'], ['imobilizacao', 'Imobilização']];
// Valores fechados: mantêm uma fruta nova dentro da mesma faixa das originais.
function efeito(tipo, forca, condicao) {
  const i = Number(forca); // 1 fraco, 2 médio, 3 forte
  const e = { passivo: [{ tipo: 'passivo', def: 1 }, { tipo: 'passivo', reducao: 1 }, { tipo: 'passivo', pv: 3 }][i - 1],
    ataque: { tipo: 'ataque', dano: [3, 5, 7][i - 1] },
    cura: { tipo: 'cura', valor: [4, 6, 10][i - 1] },
    fortalecer: { tipo: 'efeito', alvo: 'si', turnos: 3, dano: i, def: i > 2 ? 1 : 0 } }[tipo];
  return condicao && tipo === 'ataque' ? { ...e, condicao } : e;
}

export function painelCatalogo() {
  const nome = h('input', { placeholder: 'Nome da fruta', maxLength: 80 });
  const categoria = selecao('Categoria', [['paramecia', 'Paramecia'], ['zoan', 'Zoan'], ['logia', 'Logia']]);
  const descricao = h('input', { placeholder: 'Descrição' });
  const limitacoes = h('input', { placeholder: 'Limitações e contramedidas', value: 'Não nada. Vulnerável a Haki e Kairouseki.' });
  const linhas = NIVEIS.map((n, i) => ({ n,
    nome: h('input', { placeholder: `Habilidade do nível ${n}`, maxLength: 80 }),
    tipo: selecao(`Efeito do nível ${n}`, [['passivo', 'Passivo'], ['ataque', 'Ataque'], ['fortalecer', 'Fortalecer'], ['cura', 'Cura']], i ? 'ataque' : 'passivo'),
    forca: selecao(`Potência do nível ${n}`, [[1, 'Fraca'], [2, 'Média'], [3, 'Forte']], Math.min(3, i + 1)),
    cond: selecao(`Condição do nível ${n}`, CONDICOES) }));

  const eNome = h('input', { placeholder: 'Nome do equipamento', maxLength: 80 });
  const espaco = selecao('Espaço', [['arma', 'Arma'], ['armadura', 'Armadura'], ['anel', 'Anel'], ['colar', 'Colar'], ['acessorio', 'Acessório'], ['consumivel', 'Consumível']]);
  const raridade = selecao('Raridade', [['comum', 'Comum'], ['incomum', 'Incomum'], ['raro', 'Raro'], ['lendario', 'Lendário']]);
  const dano = selecao('Dano da arma', [[3, 'Leve (3)'], [5, 'Média (5)'], [7, 'Pesada (7)']]);
  const pericia = selecao('Perícia da arma', [['espadas', 'Espadas'], ['armas_fogo', 'Armas de fogo'], ['artes_marciais', 'Artes marciais']]);
  const bonus = selecao('Bônus', [['', 'Sem bônus'], ['acerto:1', '+1 ataque'], ['dano:1', '+1 dano'], ['dano:2', '+2 dano'], ['def:1', '+1 DEF'], ['pv:3', '+3 PV'], ['vigor:2', '+2 Vigor'], ['iniciativa:1', '+1 iniciativa'], ['cura:6', 'Consumível: cura 6']]);

  const el = h('details', {}, h('summary', {}, 'Conteúdo da campanha (frutas e equipamentos)'),
    h('h3', {}, 'Nova Akuma no Mi'),
    h('div', { className: 'linha' }, nome, categoria), descricao, limitacoes,
    linhas.map((l) => h('div', { className: 'linha' }, l.nome, l.tipo, l.forca, l.cond)),
    botao('Cadastrar fruta', async () => {
      if (!nome.value.trim() || linhas.some((l) => !l.nome.value.trim())) throw new Error('Preencha o nome da fruta e das oito habilidades.');
      const f = await exec(db.from('frutas').insert({ nome: nome.value.trim(), categoria: categoria.value,
        descricao: descricao.value, limitacoes: limitacoes.value }).select().single());
      try {
        await exec(db.from('habilidades').insert(linhas.map((l, i) => ({ origem: 'fruta', dono: f.id, nivel: l.n, nome: l.nome.value.trim(),
          efeito: { ...efeito(l.tipo.value, l.forca.value, l.cond.value),
            ...(l.tipo.value === 'ataque' && REFORCO[l.n] ? { bonus_dano: REFORCO[l.n] } : {}) },
          vigor: l.tipo.value === 'passivo' ? 0 : [2, 2, 3, 4, 6, 6, 7, 9][i] }))));
      } catch (e) { await exec(db.from('frutas').delete().eq('id', f.id)); throw e; }
      nome.value = ''; descricao.value = ''; linhas.forEach((l) => { l.nome.value = ''; }); atualizar();
    }),
    h('h3', {}, 'Novo equipamento'),
    h('div', { className: 'linha' }, eNome, espaco, raridade, dano, pericia, bonus),
    botao('Cadastrar equipamento', async () => {
      if (!eNome.value.trim()) throw new Error('Informe o nome do equipamento.');
      const arma = espaco.value === 'arma';
      const [k, v] = bonus.value.split(':');
      await exec(db.from('equipamentos').insert({ nome: eNome.value.trim(), categoria: espaco.selectedOptions[0].text, espaco: espaco.value,
        raridade: raridade.value, dano: arma ? Number(dano.value) : 0, pericia: arma ? pericia.value : null,
        atributo: arma && pericia.value === 'armas_fogo' ? 'destreza' : 'forca', fogo: arma && pericia.value === 'armas_fogo',
        bonus: k ? { [k]: Number(v) } : {} }));
      eNome.value = ''; atualizar();
    }));
  return { el };
}
