// Funções puras: ler o capítulo colado e montar o pedido para a IA.

const TITULOS = /^(t[íi]tulo|ler em voz alta|cenas|npcs?|inimigos|segredo(?: do mestre)?|se o grupo travar)\s*(?::\s*(.*))?$/i;
const CHAVES = { 'título': 'titulo', titulo: 'titulo', 'ler em voz alta': 'ler', cenas: 'cenas', npc: 'npcs', npcs: 'npcs',
  inimigos: 'inimigos', segredo: 'segredo', 'segredo do mestre': 'segredo', 'se o grupo travar': 'travar' };
const MARCADOR = /^(?:[-*•]\s+|\d+\s*[.)]\s+|cena\s+\d+\s*[:.–—-]?\s*)/i;
const semEnfase = (l) => l.replace(/\*\*|__/g, '');

export function lerCapitulo(texto) {
  const secoes = {};
  const antes = [];
  let atual = null;
  for (const linha of String(texto).replace(/\r/g, '').split('\n')) {
    const limpa = semEnfase(linha).replace(/^\s*#+\s*/, '').trim();
    const m = limpa.match(TITULOS);
    if (m) {
      atual = CHAVES[m[1].toLowerCase()];
      secoes[atual] ??= [];
      if (m[2]) secoes[atual].push(m[2]);
    } else (atual ? secoes[atual] : antes).push(semEnfase(linha));
  }
  const junto = (k) => (secoes[k] || []).join('\n').trim();

  // Cenas: se houver marcadores (1. / - / Cena 2), as linhas sem marcador continuam a cena anterior.
  const linhas = (secoes.cenas || []).map((l) => l.trim().replace(/^#+\s*/, '')).filter((l) => l && !/^-{3,}$/.test(l));
  const marcado = linhas.some((l) => MARCADOR.test(l));
  const cenas = [];
  for (const l of linhas) {
    const item = l.replace(MARCADOR, '').trim();
    if (marcado && !MARCADOR.test(l) && cenas.length) cenas[cenas.length - 1] += ' ' + l;
    else if (item) cenas.push(item);
  }

  return {
    reconhecido: Object.keys(secoes).some((k) => k !== 'titulo'),
    titulo: junto('titulo').split('\n')[0] || '',
    antes: antes.join('\n').trim(),
    ler: junto('ler'), cenas, npcs: junto('npcs'), inimigos: junto('inimigos'),
    segredo: junto('segredo'), travar: junto('travar'),
  };
}

export const PEDIDOS = {
  'Próximo capítulo': 'Crie o próximo capítulo da campanha, continuando do que realmente aconteceu.',
  'NPC na hora': 'Crie um NPC com nome, jeito de falar, o que quer e o que esconde.',
  'O grupo saiu do roteiro': 'Os jogadores fizeram algo que não previ. Dê 3 caminhos curtos para continuar agora.',
  'Resumo da sessão': 'Resuma a sessão em até 8 linhas e depois liste as pontas soltas, uma por linha. Não invente fatos.',
};

export const FORMATO = `Responda exatamente com estes títulos, um por linha, nesta ordem:
Título:
Ler em voz alta:
Cenas:
(3 a 5 cenas numeradas, uma por linha)
NPCs:
Inimigos:
Segredo:
Se o grupo travar:`;

const itens = (lista) => lista.map((n) => `- ${n}`).join('\n');

/** notas: da mais antiga para a mais nova. */
export function montarPedido({ tipo, extra = '', memoria = '', grupo = [], capitulo = null, notas = [] }) {
  let corte = -1;
  notas.forEach((n, i) => { if (n.tipo === 'Resumo') corte = i; });
  const resumos = notas.filter((n) => n.tipo === 'Resumo').slice(-3).map((n) => n.texto);
  const recentes = notas.slice(corte + 1).filter((n) => !['Resumo', 'NPC', 'Ponta solta'].includes(n.tipo));
  const npcs = notas.filter((n) => n.tipo === 'NPC').slice(-30).map((n) => n.texto);
  const pontas = notas.filter((n) => n.tipo === 'Ponta solta' && !n.resolvida).map((n) => n.texto);

  const blocos = ['Você é meu assistente de mestre numa campanha de RPG de One Piece, com sistema D10 próprio (não é D&D). Escreva em português do Brasil.'];
  const bloco = (nome, corpo) => { if (corpo) blocos.push(`## ${nome}\n${corpo}`); };
  bloco('Memória da campanha', memoria.trim());
  bloco('Grupo', itens(grupo.map((p) => [p.nome, p.raca, p.classe, p.nivel && `nível ${p.nivel}`].filter(Boolean).join(', '))));
  bloco('Resumos anteriores', resumos.join('\n\n'));
  if (capitulo) {
    const cenas = lerCapitulo(capitulo.texto).cenas;
    bloco('Capítulo atual: ' + capitulo.titulo, itens(cenas.map((c) =>
      `${capitulo.cenas_feitas.includes(c) ? '[aconteceu]' : '[NÃO aconteceu ainda]'} ${c}`)));
  }
  bloco(corte >= 0 ? 'O que aconteceu desde o último resumo' : 'O que aconteceu', itens(recentes.map((n) => `${n.tipo}: ${n.texto}`)));
  bloco('NPCs', itens(npcs));
  bloco('Pontas soltas', itens(pontas));
  bloco('Pedido', [PEDIDOS[tipo], extra.trim()].filter(Boolean).join('\n'));
  if (tipo === 'Próximo capítulo') bloco('Formato da resposta', FORMATO);
  return blocos.join('\n\n');
}
