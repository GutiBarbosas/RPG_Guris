// SOMENTE PARA TESTES. Junta numa porta: arquivos estáticos, uma autenticação
// mínima (substitui o Supabase Auth) e o PostgREST real em /rest/v1.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEGREDO = 'segredo-apenas-para-testes-locais-0123456789';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (dados) => {
  const corpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(dados)}`;
  return `${corpo}.${crypto.createHmac('sha256', SEGREDO).update(corpo).digest('base64url')}`;
};
export const ANON = jwt({ role: 'anon', exp: 4102444800 });

export async function iniciar(porta = 54400, portaRest = 54401) {
  const banco = new pg.Pool({ host: '127.0.0.1', port: 54329, user: 'postgres', database: 'postgres' });
  const rest = spawn(process.env.PGRST_BIN || 'postgrest', [], { stdio: 'ignore', env: {
    ...process.env, PGRST_DB_URI: 'postgres://authenticator:teste@127.0.0.1:54329/postgres',
    PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SEGREDO,
    PGRST_SERVER_PORT: String(portaRest), PGRST_DB_MAX_ROWS: '1000' } });
  rest.on('error', () => { console.error('PostgREST não encontrado (defina PGRST_BIN).'); process.exit(1); });
  for (let i = 0; ; i++) {
    try { if ((await fetch(`http://127.0.0.1:${portaRest}/`)).ok) break; } catch { /* subindo */ }
    if (i > 100) throw new Error('PostgREST não respondeu.');
    await new Promise((r) => setTimeout(r, 100));
  }

  const usuario = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email,
    app_metadata: {}, user_metadata: u.raw_user_meta_data || {}, created_at: new Date().toISOString() });
  const sessao = (u) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return { access_token: jwt({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, exp }),
      token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: u.id, user: usuario(u) };
  };
  const vercel = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8'));
  const cabecalhos = Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value]));

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const partes = []; for await (const c of req) partes.push(c);
    const corpo = Buffer.concat(partes);
    const json = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    try {
      if (url.pathname.startsWith('/rest/v1/')) {
        const h = { ...req.headers }; delete h.host; delete h.connection; delete h['content-length'];
        const r = await fetch(`http://127.0.0.1:${portaRest}${url.pathname.slice(8)}${url.search}`,
          { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : corpo });
        const saida = Object.fromEntries(r.headers); delete saida['transfer-encoding']; delete saida['content-encoding'];
        const buf = Buffer.from(await r.arrayBuffer());
        res.writeHead(r.status, saida); return res.end(buf);
      }
      if (url.pathname === '/auth/v1/signup') {
        const d = JSON.parse(corpo);
        const { rows } = await banco.query(
          'insert into auth.users (email, senha, raw_user_meta_data) values ($1,$2,$3) on conflict do nothing returning *',
          [d.email, d.password, d.data || {}]);
        return rows[0] ? json(200, sessao(rows[0])) : json(422, { msg: 'User already registered' });
      }
      if (url.pathname === '/auth/v1/token') {
        const d = JSON.parse(corpo);
        const { rows } = url.searchParams.get('grant_type') === 'password'
          ? await banco.query('select * from auth.users where email=$1 and senha=$2', [d.email, d.password])
          : await banco.query('select * from auth.users where id=$1', [d.refresh_token]);
        return rows[0] ? json(200, sessao(rows[0])) : json(400, { error_description: 'Invalid login credentials' });
      }
      if (url.pathname === '/auth/v1/logout') { res.writeHead(204); return res.end(); }
      if (url.pathname === '/js/config.js') {
        res.writeHead(200, { 'content-type': 'text/javascript' });
        return res.end(`window.CONFIG={SUPABASE_URL:'http://127.0.0.1:${porta}',SUPABASE_ANON_KEY:'${ANON}'};`);
      }
      const arquivo = path.join(raiz, 'public', url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
      if (!arquivo.startsWith(path.join(raiz, 'public')) || !fs.existsSync(arquivo)) { res.writeHead(404); return res.end(); }
      const tipos = { '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
      res.writeHead(200, { ...cabecalhos, 'content-type': tipos[path.extname(arquivo)] });
      res.end(fs.readFileSync(arquivo));
    } catch (e) { json(500, { message: e.message }); }
  });
  await new Promise((r) => servidor.listen(porta, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${porta}`, banco,
    async parar() { servidor.closeAllConnections(); servidor.close(); rest.kill(); await banco.end(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await iniciar();
  console.log('PRONTO http://127.0.0.1:54400');
}
