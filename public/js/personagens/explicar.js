// Textos dos balões: para que serve cada número e de onde vem cada parte dele.
// Só leitura. Os valores oficiais são os do banco; aqui só se mostra a composição.
import { balao } from '../core/balao.js';
import { modificador, XP_NIVEL } from '../regras/regras.js';

export const ATRIBUTO = {
  forca: { nome: 'Força', resumo: 'Potência física.', usa: ['Acerto e dano com a maioria das armas corpo a corpo'] },
  destreza: { nome: 'Destreza', resumo: 'Agilidade e mira.', usa: ['DEF (ser mais difícil de acertar)', 'Iniciativa (agir antes)', 'Acerto com armas de fogo e leves (no dano de arma de fogo, só metade)'] },
  constituicao: { nome: 'Constituição', resumo: 'Resistência do corpo.', usa: ['Vida máxima (modificador × 2)', 'Vigor, se for maior que o de Sabedoria', 'Resistir a condições, como atordoamento'] },
  inteligencia: { nome: 'Inteligência', resumo: 'Raciocínio e estudo.', usa: ['Cura do Médico', 'Ataques com engenhocas do Engenheiro'] },
  sabedoria: { nome: 'Sabedoria', resumo: 'Percepção e instinto.', usa: ['Vigor, se for maior que o de Constituição', 'Cura do Cozinheiro', 'Resistir a efeitos sobre a vontade'] },
  carisma: { nome: 'Carisma', resumo: 'Presença e personalidade.', usa: ['Habilidades do Músico'] },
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
export const sinal = (n) => (n >= 0 ? `+${n}` : String(n));
/** "10 base · +4 seus pontos": a primeira parte é sempre mostrada; as outras, só se valerem algo. */
export const conta = (partes) => partes.filter(([, v], i) => i === 0 || v).map(([n, v], i) => `${i ? sinal(v) : v} ${n}`);

/** Habilidades passivas que o personagem tem (mesma regra de public._habilidades). */
export function passivas(p, cat) {
  const anulada = Boolean(p.efeitos?.cond?.kairouseki || p.efeitos?.cond?.submerso);
  return cat.habilidades.filter((x) => x.efeito.tipo === 'passivo' && (
    (x.origem === 'classe' && x.dono === p.classe_id && x.nivel <= p.nivel)
    || (x.origem === 'raca' && x.dono === p.raca_id && x.nivel <= p.nivel)
    || (x.origem === 'fruta' && !anulada && x.dono === p.fruta_id && x.nivel <= p.nivel)
    || (x.origem === 'especializacao' && x.id === p.especializacao_id && p.nivel >= 5)));
}

/** De onde vem um bônus: passivas somam; entre equipamentos vale só o maior. */
export function fontes(chave, p, cat, itens = []) {
  const partes = passivas(p, cat).filter((x) => x.efeito[chave]).map((x) => [x.nome, x.efeito[chave]]);
  let melhor = null, pior = null;
  for (const i of itens) {
    if (!i.equipado || !(i.quantidade > 0)) continue;
    const e = cat.equipamentos.find((q) => q.id === i.equipamento_id);
    if (e?.espaco === 'arma' && (chave === 'dano' || chave === 'acerto')) continue; // vale só no ataque com ela
    const v = e?.bonus?.[chave];
    if (v < 0 && (!pior || v < pior[1])) pior = [e.nome, v];
    if (v !== undefined && (!melhor || v > melhor[1])) melhor = [e.nome, v];
  }
  const premio = (cat.premios_nivel ?? []).reduce((s, x) => s + (x.id <= p.nivel ? x[chave] ?? 0 : 0), 0);
  const tal = (p.talentos ?? []).filter((t) => t.efeito[chave]).map((t) => [`talento ${t.nome}`, t.efeito[chave] * t.pontos]);
  return [...partes, ...tal, ...(premio ? [['dos prêmios de nível', premio]] : []), ...(melhor && melhor[1] > 0 ? [melhor] : []), ...(pior ? [pior] : []), ...doMestre(chave, p)];
}

/** Bônus que o mestre lançou, cada um com o seu motivo. */
export const doMestre = (chave, p) => (p.bonus_mestre ?? []).filter((b) => b.chave === chave).map((b) => [`do mestre: ${b.motivo}`, b.valor]);

export function contaAtributo(k, p, cat) {
  const classe = cat.classes.find((c) => c.id === p.classe_id), raca = cat.racas.find((r) => r.id === p.raca_id);
  return conta([['base', 10], ['dos seus pontos', p.distribuicao?.[k] ?? 0],
    [`da classe ${classe?.nome ?? ''}`, p.attr_classe === k ? 2 : 0],
    [`da raça ${raca?.nome ?? ''}`, p.attr_raca === k ? 1 : 0], ['de evolução', p.melhorias?.[k] ?? 0], ...doMestre(k, p)]
    .concat(p[k] === 18 ? [['(o máximo de um atributo é 18)', 0]] : []));
}

/** PV, Vigor, DEF e iniciativa, com as partes de cada um. */
export function derivados(p, cat, itens) {
  const classe = cat.classes.find((c) => c.id === p.classe_id);
  const con = modificador(p.constituicao), des = modificador(p.destreza), sab = modificador(p.sabedoria);
  const soma = (partes) => partes.reduce((s, [, v]) => s + v, 0);
  const monta = (base, chave, minimo = -Infinity) => {
    const partes = [...base, ...fontes(chave, p, cat, itens)];
    return { total: Math.max(minimo, soma(partes)), partes };
  };
  return {
    vida_max: monta([[`base de ${classe.nome}`, classe.pv], ['de Constituição (× 2)', con * 2], ['dos níveis', 2 * (p.nivel - 1)]], 'pv', 1),
    vigor_max: monta([[`base de ${classe.nome}`, classe.vigor], ['do nível', p.nivel], [con >= sab ? 'de Constituição' : 'de Sabedoria', Math.max(con, sab, 0)]], 'vigor'),
    defesa: monta([['base', 7], ['de Destreza', des]], 'def'),
    iniciativa_bonus: monta([['de Destreza', des]], 'iniciativa'),
  };
}
// Se a conta daqui divergir do banco, mostra a diferença em vez de esconder.
const fechar = (d, oficial) => conta(oficial === d.total ? d.partes : [...d.partes, ['de outros ajustes', oficial - d.total]]);

export const GANHOS = { 2: 'uma perícia treinada', 3: 'habilidade de classe e Técnica Especial', 4: '+2 pontos de atributo', 5: 'especialização de classe',
  6: 'habilidade de classe', 7: 'habilidade de classe e Técnica Avançada', 8: '+2 pontos de atributo', 9: 'especialista em uma perícia', 10: 'habilidade máxima',
  11: 'nova perícia treinada', 12: '+2 pontos de atributo', 13: 'poder novo da Akuma no Mi', 14: 'Técnica Suprema', 15: 'mais uma especialidade em perícia',
  16: '+2 pontos de atributo e Despertar da fruta', 17: 'Haki até o domínio 5 (com o mestre)', 18: 'Técnica Lendária', 19: 'nova perícia treinada', 20: 'golpe definitivo da fruta' };

const PREMIO = [['pv', 'PV (x o multiplicador de HP)'], ['vigor', 'Vigor'], ['def', 'DEF'], ['acerto', 'ataque'], ['dano', 'dano'], ['iniciativa', 'iniciativa'], ['cura', 'cura']];
export const textoPremio = (cat, n) => {
  const x = cat.premios_nivel?.find((r) => r.id === n);
  return x ? `Prêmio “${x.titulo}”: ${PREMIO.filter(([k]) => x[k]).map(([k, t]) => `+${x[k]} ${t}`).join(', ')}` : null;
};

/** Liga os balões dos campos da ficha. */
export function explicarCampos(campos, p, cat, itens) {
  const d10 = p.sistema === 'd10' && cat.classes.some((c) => c.id === p.classe_id);
  const textos = {};
  for (const [k, a] of Object.entries(ATRIBUTO)) {
    const mod = modificador(p[k]);
    const pericias = cat.pericias.filter((s) => s.atributo === k).map((s) => s.nome).join(', ');
    textos[k] = () => ({ titulo: d10 ? `${a.nome} ${p[k]} (${sinal(mod)})` : a.nome, blocos: [
      [null, a.resumo],
      ['Serve para', [pericias ? `Testes de ${pericias}` : null, ...a.usa].filter(Boolean)],
      d10 ? ['De onde vem', contaAtributo(k, p, cat)] : null,
      d10 ? [null, `O ${sinal(mod)} é o que entra no dado: D10 ${sinal(mod)}.`] : null] });
  }
  const numero = (titulo, resumo, chave) => () => ({ titulo: d10 ? `${titulo} ${p[chave]}` : titulo, blocos: [
    [null, resumo], d10 ? ['De onde vem', fechar(derivados(p, cat, itens)[chave], p[chave])] : null] });
  textos.vida_max = numero('Vida máxima', 'Quanto dano você aguenta antes de cair.', 'vida_max');
  textos.defesa = numero('Defesa', 'O ataque inimigo precisa alcançar este número para acertar.', 'defesa');
  textos.vida_atual = () => ({ titulo: 'Vida atual', blocos: [[null, 'Baixa quando você leva dano e sobe com cura ou descanso. Em 0, você fica inconsciente.']] });
  textos.nivel = () => ({ titulo: `Nível ${p.nivel}`, blocos: [[null, 'Sobe sozinho quando o mestre concede XP.'],
    d10 && GANHOS[p.nivel + 1] ? ['No próximo nível', GANHOS[p.nivel + 1]] : null] });
  textos.xp = () => ({ titulo: 'Experiência (XP)', blocos: [[null, XP_NIVEL[p.nivel]
    ? `Faltam ${XP_NIVEL[p.nivel] - p.xp} XP para o nível ${p.nivel + 1}.` : 'Você está no nível máximo.'], [null, 'Quem concede é o mestre.']] });
  textos.classe = () => {
    const c = cat.classes.find((x) => x.id === p.classe_id);
    return { titulo: c?.nome ?? 'Classe', blocos: c ? [[null, c.descricao], ['Ponto forte', c.vantagens], ['Ponto fraco', c.limitacoes]]
      : [[null, 'Seu estilo de luta: define vida, Vigor, perícias e habilidades.']] };
  };
  textos.raca = () => {
    const r = cat.racas.find((x) => x.id === p.raca_id);
    return { titulo: r?.nome ?? 'Raça', blocos: r ? [[null, r.descricao], ['Traço', cat.habilidades.filter((x) => x.origem === 'raca' && x.dono === r.id).map((x) => `${x.nome}: ${x.descricao}`)],
      r.limitacoes ? ['Limitação', r.limitacoes] : null] : [[null, 'Seu povo: dá +1 em um atributo e um traço próprio.']] };
  };
  textos.dinheiro = () => ({ titulo: 'Dinheiro', blocos: [[null, 'Seu saldo. Cada mudança fica no histórico.']] });
  for (const [k, texto] of Object.entries(textos)) {
    const el = campos[k]?.el;
    if (el) balao(el, campos[k].entrada.closest('label').firstChild.textContent, texto);
  }
}

/** Balão de uma perícia: a mesma conta que o banco faz na rolagem (public.testar). */
export function textoPericia(s, p, grau) {
  const mod = modificador(p[s.atributo]);
  const cansaco = p.efeitos?.cond?.cansaco ? -2 : 0, veneno = p.efeitos?.cond?.envenenamento ? -1 : 0;
  const total = mod + grau + cansaco + veneno;
  return () => ({ titulo: `${s.nome} ${sinal(total)}`, blocos: [
    [null, PERICIA[s.id] ?? s.nome],
    ['De onde vem', [`${sinal(mod)} de ${ATRIBUTO[s.atributo].nome}`,
      grau ? `${sinal(grau)} ${grau === 4 ? 'de especialista' : 'de treino'}` : 'sem treino nesta perícia',
      cansaco ? `${cansaco} de Cansaço` : null, veneno ? `${veneno} de Envenenamento` : null].filter(Boolean)],
    [null, `Clique na perícia para rolar D10 ${sinal(total)}. A dificuldade é o mestre quem diz.`]] });
}
