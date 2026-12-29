import { db, exec } from '../core/supabase.js';
import { h, botao } from '../core/dom.js';

export function telaEntrada(raiz) {
  const nome = h('input', { autocomplete: 'nickname', maxLength: 60 });
  const email = h('input', { type: 'email', autocomplete: 'email', required: true });
  const senha = h('input', { type: 'password', autocomplete: 'current-password', minLength: 8, required: true });
  const msg = h('p', { className: 'estado erro', role: 'alert' });
  const rotular = (t, e) => h('label', { className: 'campo' }, h('span', {}, t), e);
  const enviar = async (criar) => {
    msg.textContent = '';
    if (!email.value || senha.value.length < 8) { msg.textContent = 'Informe o e-mail e uma senha de 8 caracteres ou mais.'; return; }
    const cred = { email: email.value.trim(), password: senha.value };
    const { data, error } = criar
      ? await db.auth.signUp({ ...cred, options: { data: { nome: nome.value.trim() } } })
      : await db.auth.signInWithPassword(cred);
    if (error) msg.textContent = /invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.' : 'Não foi possível: ' + error.message;
    else if (criar && !data.session) msg.textContent = 'Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.';
  };
  const form = h('form', { onsubmit: (e) => { e.preventDefault(); enviar(false); } },
    rotular('E-mail', email), rotular('Senha', senha),
    h('div', { className: 'linha' }, h('button', { type: 'submit' }, 'Entrar')),
    h('details', {}, h('summary', {}, 'Primeiro acesso'),
      rotular('Seu nome na mesa', nome),
      botao('Criar conta', () => enviar(true))),
    msg);
  raiz.replaceChildren(h('section', { className: 'entrada' }, h('h2', {}, 'Mesa de RPG'), form));
}

export function telaPendente(raiz, perfil) {
  raiz.replaceChildren(h('section', { className: 'entrada' },
    h('h2', {}, 'Aguardando o mestre'),
    h('p', {}, `${perfil.nome}, sua conta existe, mas ainda não tem acesso. Peça ao mestre para ativá-la.`),
    botao('Verificar de novo', () => location.reload()),
    botao('Sair', sair)));
}

export async function sair() {
  await db.auth.signOut();
  location.reload();
}

export const carregarPerfil = (id) => exec(db.from('perfis').select('*').eq('id', id).maybeSingle());
