// O build nunca pode publicar chave secreta. Trabalha numa cópia temporária.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rpg-cfg-'));
fs.cpSync('scripts', path.join(dir, 'scripts'), { recursive: true });
fs.cpSync('public/js/config.js', path.join(dir, 'public/js/config.js'), { recursive: true });
const rodar = (env) => spawnSync('node', [path.join(dir, 'scripts/build-config.js')], { env: { PATH: process.env.PATH, ...env } });
const jwt = (role) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`;

test('config: recusa ausente e secreta; aceita pública', () => {
  const url = 'https://exemplo.supabase.co';
  assert.equal(rodar({}).status, 1);
  assert.equal(rodar({ SUPABASE_URL: url }).status, 1);
  assert.equal(rodar({ SUPABASE_URL: url, SUPABASE_ANON_KEY: 'sb_secret_abc' }).status, 1);
  assert.equal(rodar({ SUPABASE_URL: url, SUPABASE_ANON_KEY: jwt('service_role') }).status, 1);
  assert.equal(rodar({ SUPABASE_URL: url, SUPABASE_ANON_KEY: jwt('anon') }).status, 0);
  assert.equal(rodar({ SUPABASE_URL: url, SUPABASE_ANON_KEY: 'sb_publishable_abc' }).status, 0);
});
