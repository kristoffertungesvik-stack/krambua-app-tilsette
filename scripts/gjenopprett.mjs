// Gjer ein nedlasta sikkerheitskopi om til SQL. Bruk: node scripts/gjenopprett.mjs krambua-sikkerheitskopi-….json > gjenopprett.sql
// Køyr SQL-fila i ein NY, tom database der migreringane er køyrde. Innloggingar er ikkje med i kopien: alle blir inviterte på nytt.
import { readFileSync } from 'node:fs';
const k = JSON.parse(readFileSync(process.argv[2], 'utf8')); if (k.format !== 'krambua-kopi-1') throw new Error('Ukjent fil');
const q = (x) => `'${JSON.stringify(x).replace(/'/g, "''")}'`; const out = ['begin;', 'set local session_replication_role = replica;'];
for (const [t, r] of Object.entries(k.data)) { if (t === 'memberships') r.forEach((m) => { m.user_id = null; }); const ident = ['clock_events', 'timesheet_approvals', 'legacy_records', 'audit_logs', 'products'].includes(t);
  for (let i = 0; i < r.length; i += 100) out.push(`insert into public.${t}${ident ? ' overriding system value' : ''} select ${ident ? '(x).*' : 'x.*'} from jsonb_populate_recordset(null::public.${t}, ${q(r.slice(i, i + 100))}::jsonb) x;`);
  if (ident) out.push(`select setval(pg_get_serial_sequence('public.${t}', 'id'), (select coalesce(max(id), 0) + 1 from public.${t}), false);`); }
out.push('commit;'); console.log(out.join('\n'));
