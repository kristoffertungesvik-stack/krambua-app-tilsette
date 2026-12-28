import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

/** Nettlesaren får berre snakke med oss sjølve og databasen, og berre køyre vår eigen kode. */
const csp = (db: string): Plugin => ({
  name: 'csp', apply: 'build',
  transformIndexHtml: (html) => {
    const ws = db.replace(/^http/, 'ws');
    const p = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ${db} ${ws}; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'`;
    return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${p}">`);
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const key = env.VITE_SUPABASE_KEY ?? '';
  // stoppar bygget om nokon legg inn ein hemmeleg nøkkel ved eit uhell
  if (/^sb_secret_/.test(key) || (key.split('.')[1] && Buffer.from(key.split('.')[1], 'base64url').toString().includes('service_role'))) throw new Error('VITE_SUPABASE_KEY er ein hemmeleg nøkkel. Bruk «publishable»-nøkkelen.');
  return { base: env.VITE_BASE ?? '/krambua-app-tilsette/', plugins: [react(), tailwind(), csp(env.VITE_SUPABASE_URL ?? '')], build: { target: 'es2022', assetsInlineLimit: 0 } };
});
