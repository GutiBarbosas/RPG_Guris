// Gera public/js/config.js a partir das variáveis de ambiente (Vercel).
const fs = require('fs');
const path = require('path');
const destino = path.join(__dirname, '..', 'public', 'js', 'config.js');
const { SUPABASE_URL: url, SUPABASE_ANON_KEY: chave } = process.env;

function falhar(m) { console.error('ERRO: ' + m); process.exit(1); }

function secreta(k) {
  if (k.startsWith('sb_secret_')) return true;
  const parte = k.split('.')[1];
  if (!parte) return false;
  try { return JSON.parse(Buffer.from(parte, 'base64url')).role !== 'anon'; } catch { return false; }
}

if (!url && !chave) {
  if (/SUPABASE_URL:\s*'https:/.test(fs.readFileSync(destino, 'utf8'))) {
    console.log('config.js já preenchido manualmente.');
    process.exit(0);
  }
  falhar('Defina SUPABASE_URL e SUPABASE_ANON_KEY (ou preencha public/js/config.js).');
}
if (!url || !chave) falhar('Defina as duas variáveis: SUPABASE_URL e SUPABASE_ANON_KEY.');
if (secreta(chave)) falhar('A chave informada é SECRETA (service_role). Use a chave anon/publishable.');
fs.writeFileSync(destino, `window.CONFIG = ${JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: chave }, null, 2)};\n`);
console.log('config.js gerado.');
