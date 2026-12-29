import { useRef, useState } from 'react';
import { DatabaseBackup, FolderInput } from 'lucide-react';
import { refresh, useApp } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, rpc, sb } from '../lib/supabase';
import { download } from '../lib/csv';
import { dayOf } from '../lib/time';
import { Note, Section, useAct } from '../ui/ui';

const TABLES = ['organizations', 'memberships', 'locations', 'shifts', 'time_entries', 'breaks', 'clock_events', 'timesheet_approvals', 'tasks', 'task_completions', 'announcements', 'chat_rooms', 'chat_messages', 'shift_swaps', 'products', 'order_items', 'legacy_records', 'audit_logs'];
type Old = { format: string; members: unknown[]; tasks: unknown[]; completions: unknown[]; shifts: unknown[]; records: unknown[]; message?: string };

export function Data() {
  const { t } = useI18n(); const { org, reload } = useApp(); const [busy, run] = useAct(); const file = useRef<HTMLInputElement>(null); const [step, setStep] = useState(''); const [res, setRes] = useState<Record<string, number> | null>(null);
  const backup = () => run(async () => {
    const data: Record<string, unknown[]> = {};
    for (const tb of TABLES) { setStep(tb); data[tb] = []; for (let p = 0; ; p++) { const size = tb === 'legacy_records' ? 20 : 500; const r = await rows<unknown[]>(sb.from(tb).select('*').eq(tb === 'organizations' ? 'id' : 'organization_id', org.id).order('id').range(p * size, p * size + size - 1)); data[tb].push(...r); if (r.length < size) break; } }
    download(`krambua-sikkerheitskopi-${dayOf(Date.now())}.json`, JSON.stringify({ format: 'krambua-kopi-1', laga: new Date().toISOString(), data }), 'application/json');
  }, t('Kopien er lasta ned. Legg han ein trygg stad.', 'Kopien er lastet ned. Legg den et trygt sted.', 'Backup downloaded. Keep it somewhere safe.')).finally(() => setStep(''));
  const bring = (f: File) => run(async () => {
    setRes(null); const d = JSON.parse(await f.text()) as Old; if (d.format !== 'krambua-1') throw new Error('BAD_FILE'); const sum: Record<string, number> = {};
    const send = async (x: Partial<Old>) => { const r = await rpc<Record<string, number>>('import_legacy', { p_org: org.id, p_data: { format: d.format, ...x } }); for (const k in r) sum[k] = (sum[k] ?? 0) + r[k]; };
    const parts: Partial<Old>[] = [{ members: d.members, tasks: d.tasks, message: d.message }]; for (const k of ['completions', 'shifts', 'records'] as const) { const size = k === 'records' ? 8 : 250; for (let i = 0; i < d[k].length; i += size) parts.push({ [k]: d[k].slice(i, i + size) }); }
    for (let i = 0; i < parts.length; i++) { setStep(`${i + 1}/${parts.length}`); await send(parts[i]); } 
    // varelista og bestillingane ligg i den same fila
    const raw = (k: string) => (d.records as { key: string; payload: any }[]).find((r) => r.key === k)?.payload; const goods = (k: string, learned: boolean) => Object.entries((raw(k)?.varer ?? {}) as Record<string, string>).map(([ean, name]) => ({ ean, name, learned })); const list = [...goods('varer-laert.json', true), ...goods('varer.json', false)];
    const orders = ((raw('bestilling.json')?.items ?? []) as { id: string; tekst: string; namn: string; tid: number; ean?: string; bestilt?: { namn: string; tid: number } }[]).map((o) => ({ key: o.id, name: o.tekst, ean: o.ean, by: o.namn, at: new Date(o.tid).toISOString(), ordered_by: o.bestilt?.namn, ordered_at: o.bestilt && new Date(o.bestilt.tid).toISOString() }));
    for (let i = 0; i < list.length || i === 0; i += 1000) { setStep(`${Math.min(i + 1000, list.length)}/${list.length}`); const r = await rpc<Record<string, number>>('import_products', { p_org: org.id, p_products: list.slice(i, i + 1000), p_orders: i ? [] : orders }); for (const k in r) sum[k] = (sum[k] ?? 0) + r[k]; }
    setRes(sum); await reload(); refresh();
  }).finally(() => setStep(''));
  return <Section title={t('Data', 'Data', 'Data')}><div className="card rows">
    <button className="row" disabled={busy} onClick={backup}><DatabaseBackup size={20} /><span className="flex-1"><span className="block">{t('Last ned sikkerheitskopi', 'Last ned sikkerhetskopi', 'Download backup')}</span><span className="small block text-muted">{t('Alt i databasen, utanom private meldingar mellom andre. Gjer det kvar veke, for gratisversjonen av Supabase tek ingen kopi sjølv.', 'Alt i databasen, utenom private meldinger mellom andre. Gjør det hver uke, for gratisversjonen av Supabase tar ingen kopi selv.', 'Everything in the database except private messages between others. Do this weekly; the free Supabase plan makes no backups.')}</span></span></button>
    <button className="row" disabled={busy} onClick={() => file.current?.click()}><FolderInput size={20} /><span className="flex-1"><span className="block">{t('Hent frå den gamle appen', 'Hent fra den gamle appen', 'Import from the old app')}</span><span className="small block text-muted">{t('Vel datafila. Du kan gjere det fleire gonger utan at noko blir dobbelt.', 'Velg datafilen. Du kan gjøre det flere ganger uten at noe blir dobbelt.', 'Choose the data file. You can repeat it without duplicates.')}</span></span></button>
    <input ref={file} type="file" name="import" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) bring(f); }} />
    {step && <p className="row num text-muted" aria-live="polite">{t('Arbeider', 'Arbeider', 'Working')} … {step}</p>}
    {res && <div className="p-4"><Note><b>{t('Henta inn', 'Hentet inn', 'Imported')}:</b> {[[res.members, t('personar', 'personer', 'people')], [res.tasks, t('oppgåver', 'oppgaver', 'tasks')], [res.completions, t('avkryssingar', 'avkryssinger', 'completed tasks')], [res.shifts, t('vakter', 'vakter', 'shifts')], [res.products, t('varer', 'varer', 'products')], [res.orders, t('bestillingar', 'bestillinger', 'orders')], [res.records, t('andre filer', 'andre filer', 'other files')]].map(([n, l]) => `${n ?? 0} ${l}`).join(', ')}.</Note></div>}
  </div></Section>;
}
