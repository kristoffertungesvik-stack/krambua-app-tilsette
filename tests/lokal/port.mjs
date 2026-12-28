// Bind saman auth og REST på same adresse som Supabase brukar, og viser den ferdigbygde appen.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
http.createServer((q, s) => {
  if (q.method === 'OPTIONS') { s.writeHead(204, { ...cors, 'access-control-allow-headers': q.headers['access-control-request-headers'] ?? '*' }); return s.end(); }
  const auth = q.url.startsWith('/auth/v1'), rest = q.url.startsWith('/rest/v1'); if (!auth && !rest) { s.writeHead(404, cors); return s.end(); }
  const h = { ...q.headers }; delete h.host; if (rest && h.authorization === 'Bearer test') delete h.authorization;
  const p = http.request({ host: '127.0.0.1', port: auth ? 9999 : 3300, path: q.url.slice(8) || '/', method: q.method, headers: h }, (r) => { const o = { ...r.headers }; for (const k of Object.keys(o)) if (k.startsWith('access-control')) delete o[k]; s.writeHead(r.statusCode, { ...o, ...cors }); r.pipe(s); });
  p.on('error', () => { s.writeHead(502, cors); s.end(); }); q.pipe(p);
}).listen(8800, '127.0.0.1');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer(async (q, s) => {
  const base = '/krambua-app-tilsette/', path = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (!path.startsWith(base)) { s.writeHead(302, { location: base }); return s.end(); }
  const f = normalize(path.slice(base.length)) || 'index.html'; try { const b = await readFile(join('dist', f === '.' ? 'index.html' : f)); s.writeHead(200, { 'content-type': types[extname(f === '.' ? 'index.html' : f)] ?? 'application/octet-stream' }); s.end(b); } catch { s.writeHead(404); s.end(); }
}).listen(8801, '127.0.0.1');
