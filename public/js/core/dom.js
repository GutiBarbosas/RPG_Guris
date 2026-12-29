/** Cria elementos sem innerHTML (textos do usuário nunca viram HTML). */
export function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return el;
}

export function avisar(texto) {
  const a = document.getElementById('aviso');
  a.textContent = texto || '';
  a.hidden = !texto;
}

/** Botão com ação assíncrona: trava durante a execução e mostra o erro. */
export function botao(rotulo, acao, props = {}) {
  const b = h('button', { type: 'button', ...props }, rotulo);
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await acao(); }
    catch (e) { alert(e.message); }
    finally { b.disabled = false; }
  });
  return b;
}

/** Atualiza uma lista sem recriar o que já existe (não perde o que está sendo digitado). */
export function lista(container) {
  const vistos = new Map();
  return function atualizar(itens, chave, criar) {
    const atuais = new Set(itens.map(chave));
    for (const [id, c] of vistos) if (!atuais.has(id)) { c.el.remove(); vistos.delete(id); }
    // Não reordena enquanto alguém digita na lista.
    const emFoco = container.contains(document.activeElement) && document.activeElement.matches('input,textarea');
    itens.forEach((item, i) => {
      const id = chave(item);
      let c = vistos.get(id);
      if (!c) { c = criar(item); vistos.set(id, c); container.insertBefore(c.el, container.children[i] || null); }
      else if (!emFoco && container.children[i] !== c.el) container.insertBefore(c.el, container.children[i] || null);
      c.atualizar(item);
    });
  };
}

export const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
