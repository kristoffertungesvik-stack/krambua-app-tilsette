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

/** Demoen: same app, men databasen er bytt ut med oppdikta data i minnet */
const demo: Plugin = { name: 'demo', enforce: 'pre', resolveId(id) { return /\/supabase$/.test(id) && id.startsWith('.') ? `${process.cwd()}/src/demo/supabase.ts` : null; },
  transformIndexHtml: (h) => h.replace(/<link rel="manifest".*\n/, '').replace(/<title>.*<\/title>/, '<title>Krambua-appen, demo</title>\n<meta name="claude:search" content="Klikkbar demo av personalappen til Krambua med oppdikta folk. Stemple inn og ut, kryss av gjeremål per vakt, byt vakt, legg varer på bestillingslista, skriv i Krambua chat, og opne kontrollpanelet for å godkjenne timar og vaktbyte. Ser ut som ein mobilapp i lyst og mørkt.">') };

export default defineConfig(({ mode }) => {
  if (mode === 'demo') return { base: './', plugins: [demo, react(), tailwind()], build: { target: 'es2022', outDir: 'dist-demo', assetsInlineLimit: 0 } };
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const key = env.VITE_SUPABASE_KEY ?? '';
  // stoppar bygget om nokon legg inn ein hemmeleg nøkkel ved eit uhell
  if (/^sb_secret_/.test(key) || (key.split('.')[1] && Buffer.from(key.split('.')[1], 'base64url').toString().includes('service_role'))) throw new Error('VITE_SUPABASE_KEY er ein hemmeleg nøkkel. Bruk «publishable»-nøkkelen.');
  return { base: env.VITE_BASE ?? '/krambua-app-tilsette/', plugins: [react(), tailwind(), csp(env.VITE_SUPABASE_URL ?? '')], build: { target: 'es2022', assetsInlineLimit: 0 } };
});
