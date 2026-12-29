const cfg = window.CONFIG || {};
export const configurado = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
export const db = configurado ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

export class ErroDeRede extends Error {}

/** Executa uma consulta do Supabase e lança erro em vez de devolvê-lo. */
export async function exec(consulta) {
  const { data, error, status } = await consulta;
  if (error) {
    if (status === 0 || status >= 500 || /fetch|network/i.test(error.message)) {
      throw new ErroDeRede('Sem conexão com o servidor.');
    }
    const traduzido = {
      23505: 'Esse registro já existe.',
      23514: 'Valor fora do permitido (confira o tamanho do texto ou o limite do número).',
      22003: 'Número grande demais.',
      '22P02': 'Formato inválido (use números inteiros onde for o caso).',
    }[error.code] || (error.code === '42501' && /row-level|permission denied/.test(error.message)
      ? 'Você não tem permissão para isso.' : error.message);
    throw Object.assign(new Error(traduzido), { code: error.code });
  }
  return data;
}
