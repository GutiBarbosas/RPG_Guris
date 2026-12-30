// Quadrinhos "?" (só leitura): o que é cada coisa e de onde vem o valor.
import { h } from '../core/dom.js';
import { modificador } from '../regras/regras.js';

const ATRIBUTO = {
  forca: ['Força', 'Potência física: golpes corpo a corpo e Atletismo.'],
  destreza: ['Destreza', 'Agilidade e mira: DEF, iniciativa e armas de fogo.'],
  constituicao: ['Constituição', 'Resistência: aumenta PV e pode aumentar o Vigor.'],
  inteligencia: ['Inteligência', 'Raciocínio e estudo: medicina, engenharia e história.'],
  sabedoria: ['Sabedoria', 'Percepção e instinto: navegação, sobrevivência e intuição.'],
  carisma: ['Carisma', 'Presença: persuadir, enganar e intimidar.'],
};
export const PERICIA = {
  atletismo: 'Correr, saltar, escalar e nadar.', acrobacia: 'Equilíbrio e manobras ágeis.',
  furtividade: 'Agir sem ser visto ou ouvido.', espadas: 'Lutar com lâminas.', armas_fogo: 'Usar pistolas, rifles e canhões.',
  artes_marciais: 'Lutar desarmado ou com manoplas.', medicina: 'Tratar ferimentos e reconhecer doenças.',
  engenharia: 'Construir e consertar.', historia: 'Conhecer o passado do mundo.', navegacao: 'Traçar rotas e ler o mar.',
  sobrevivencia: 'Achar comida, abrigo e caminho.', investigacao: 'Procurar pistas e ligar fatos.',
  persuasao: 'Convencer com argumentos.', intimidacao: 'Impor medo.', enganacao: 'Mentir e disfarçar.',
  observacao: 'Notar o que está ao redor.', intuicao: 'Perceber intenções.', rastreio: 'Seguir rastros.',
};
const sinal = (n) => (n >= 0 ? `+${n}` : String(n));

export function dica(...linhas) {
  return h('details', { className: 'dica' }, h('summary', { title: 'O que é e de onde vem o valor' }, '?'),
    h('div', {}, linhas.map((l) => h('p', {}, l))));
}
const conta = (partes) => partes.filter(([, v], i) => i === 0 || v).map(([n, v], i) => `${n} ${i ? sinal(v) : v}`).join(' · ');

/** Preenche os quadrinhos dos atributos, PV e DEF sem fechar o que estiver aberto. */
export function explicarCampos(campos, p, cat) {
  const classe = cat.classes.find((c) => c.id === p.classe_id);
  const textos = {};
  if (p.sistema === 'd10' && classe) {
    for (const [k, [nome, desc]] of Object.entries(ATRIBUTO)) {
      textos[k] = [`${nome}: ${desc}`, conta([['Base', 10], ['pontos', p.distribuicao?.[k] ?? 0],
        ['classe', p.attr_classe === k ? 2 : 0], ['raça', p.attr_raca === k ? 1 : 0], ['evolução', p.melhorias?.[k] ?? 0]])];
    }
    const con = modificador(p.constituicao), des = modificador(p.destreza);
    const pv = [['Base da classe', classe.pv], ['CON', con * 2], ['nível', 2 * (p.nivel - 1)]];
    textos.vida_max = ['PV máximo: quanto dano você aguenta.',
      conta([...pv, ['passivas/equipamento', p.vida_max - pv.reduce((s, [, v]) => s + v, 0)]])];
    textos.defesa = ['DEF: o ataque inimigo precisa alcançar este valor.',
      conta([['Base', 7], ['DES', des], ['passivas/equipamento', p.defesa - 7 - des]])];
  }
  for (const k of [...Object.keys(ATRIBUTO), 'vida_max', 'defesa']) {
    const el = campos[k]?.el;
    if (!el) continue;
    let d = el.querySelector('.dica');
    if (!d) { d = dica(); el.append(d); }
    d.hidden = !textos[k];
    d.lastChild.replaceChildren(...(textos[k] ?? []).map((t) => h('p', {}, t)));
  }
}
