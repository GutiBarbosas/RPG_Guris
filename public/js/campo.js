// Campo de formulário com salvamento automático e estados visíveis.
import { h } from './dom.js';
import { ErroDeRede } from './supabase.js';
import { Conflito, Cancelado } from './registro.js';

const pendentes = new Set();
// Campos que saíram da tela (ficha trocada, item removido) são descartados.
const limpar = () => pendentes.forEach((c) => c.el && !c.el.isConnected && pendentes.delete(c));
export const haPendencias = () => { limpar(); return pendentes.size > 0; };
window.addEventListener('beforeunload', (e) => { if (haPendencias()) { e.preventDefault(); e.returnValue = ''; } });
const repetir = () => { limpar(); pendentes.forEach((c) => c.semRede && c.salvar()); };
window.addEventListener('online', repetir);
setInterval(repetir, 5000);

// "confirmar": só grava quando a pessoa sai do campo ou tecla Enter, nunca numa
// pausa da digitação. Vale para números e para textos que vão ao histórico.
export function campo({ rotulo, tipo = 'text', valor, salvar, dica, props = {}, confirmar = tipo === 'number' }) {
  const marcar = tipo === 'checkbox';
  const entrada = h(tipo === 'textarea' ? 'textarea' : 'input',
    { ...(tipo === 'textarea' ? {} : { type: tipo }), ...props });
  const estado = h('div', { className: 'estado' });
  const el = h('label', { className: marcar ? 'campo marcar' : 'campo' },
    marcar ? [entrada, h('span', {}, rotulo), estado]
           : [h('span', {}, rotulo), entrada, estado]);
  if (dica) el.title = dica;

  let base = valor;          // último valor confirmado pelo banco
  let sujo = false;          // há digitação ainda não confirmada
  let conflito = false;
  let gravando = null;
  let relogio;

  const mostrar = (v) => { if (marcar) entrada.checked = Boolean(v); else entrada.value = v ?? ''; };
  const ler = () => {
    if (marcar) return entrada.checked;
    if (tipo !== 'number') return entrada.value;
    const n = Number(entrada.value);
    if (entrada.value.trim() === '' || !Number.isFinite(n)) throw new Error('Digite um número.');
    return n;
  };
  const dizer = (texto, classe = '', ...botoes) => {
    estado.className = 'estado ' + classe;
    estado.replaceChildren(texto, ...botoes);
  };
  const acao = (texto, fn) => h('button', { type: 'button', onclick: (e) => { e.preventDefault(); fn(); } }, texto);
  // Reenvio automático após queda: não lê um campo "confirmar" que ainda está em edição.
  const controle = { el, semRede: false, salvar: () => { if (!confirmar || document.activeElement !== entrada) enviar(); } };

  const aguardar = () => dizer('Alterado… saia do campo ou tecle Enter para salvar.');

  async function enviar() {
    clearTimeout(relogio);
    if (gravando || conflito || !sujo || entrada.readOnly) return;
    let novo;
    try { novo = ler(); } catch (e) { dizer(e.message, 'erro'); return; }
    controle.semRede = false;
    dizer('Salvando…');
    gravando = salvar(base, novo);
    try {
      base = await gravando;
      gravando = null;
      let agora; try { agora = ler(); } catch { agora = undefined; }
      if (agora === novo) { sujo = false; pendentes.delete(controle); mostrar(base); dizer('Salvo'); }
      else if (confirmar && document.activeElement === entrada) aguardar();
      else enviar();
    } catch (e) {
      gravando = null;
      if (e instanceof Cancelado) {
        sujo = false; pendentes.delete(controle); mostrar(base); dizer('Alteração cancelada.');
      } else if (e instanceof Conflito) {
        conflito = true;
        const outro = e.atual;
        const visivel = marcar ? (outro ? 'marcado' : 'desmarcado') : String(outro ?? '').slice(0, 200) || '(vazio)';
        dizer(`Outra pessoa mudou para: ${visivel} `, 'conflito',
          acao('Manter o meu', () => { conflito = false; base = outro; enviar(); }),
          acao('Usar o outro', () => { conflito = false; sujo = false; pendentes.delete(controle); base = outro; mostrar(outro); dizer(''); }));
      } else {
        controle.semRede = e instanceof ErroDeRede;
        dizer(`NÃO SALVO: ${e.message} `, 'erro', acao('Tentar de novo', enviar),
          acao('Descartar', () => { sujo = false; controle.semRede = false; pendentes.delete(controle); mostrar(base); dizer(''); }));
      }
    }
  }

  entrada.addEventListener(marcar ? 'change' : 'input', () => {
    sujo = true; pendentes.add(controle);
    clearTimeout(relogio);
    if (marcar) enviar();
    else if (confirmar) { controle.semRede = false; if (!conflito) aguardar(); } // sem reenvio de valor pela metade
    else { if (!conflito) dizer('Alterado…'); relogio = setTimeout(enviar, 900); }
  });
  if (!marcar) {
    // Trocar de janela também dispara "blur", mas o campo continua sendo o ativo: não grava.
    entrada.addEventListener('blur', () => { if (!confirmar || document.activeElement !== entrada) enviar(); });
    if (confirmar) entrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); enviar(); } });
  }
  mostrar(valor);

  return {
    el,
    entrada,
    /** Recebe o valor vindo do banco; nunca apaga o que está sendo editado. */
    atualizar(v) {
      if (sujo || gravando) return;
      if (v !== base) { base = v; mostrar(v); dizer(''); }
    },
    travar(sim) {
      if (entrada.readOnly === sim) return;
      entrada.readOnly = sim;
      if (marcar) entrada.disabled = sim;
      if (sim && sujo) { sujo = false; conflito = false; pendentes.delete(controle); mostrar(base); dizer('Edição bloqueada pelo mestre.', 'erro'); }
    },
  };
}
