import { useState } from 'react';
import { useApp } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, sb } from '../lib/supabase';
import { clock, dayOf, fmtDay } from '../lib/time';
import { useAct } from './ui';

type H = { id: number; at: string; who: string; what: string; old: Record<string, string> | null; new: Record<string, string> | null; reason: string | null };
/** Full endringshistorikk for éi føring: kven, når, gammal og ny verdi, og kvifor */
export function History({ id }: { id: string }) {
  const { t, loc } = useI18n(); const { org } = useApp(); const [list, set] = useState<H[] | null>(null); const [busy, run] = useAct();
  if (!list) return <button className="min-h-11 font-semibold text-muted underline underline-offset-4" disabled={busy} onClick={() => run(async () => { set(await rows<H[]>(sb.rpc('entry_history', { p_org: org.id, p_entry: id }))); })}>{t('Vis historikk', 'Vis historikk', 'Show history')}</button>;
  const st: Record<string, string> = { open: t('på jobb', 'på jobb', 'at work'), submitted: t('til godkjenning', 'til godkjenning', 'awaiting approval'), approved: t('godkjent', 'godkjent', 'approved'), rejected: t('avvist', 'avvist', 'rejected'), locked: t('låst', 'låst', 'locked') };
  const lab: Record<string, string> = { started_at: t('Start', 'Start', 'Start'), ended_at: t('Slutt', 'Slutt', 'End'), manual_break_min: t('Pause (min)', 'Pause (min)', 'Break (min)'), status: t('Status', 'Status', 'Status') };
  const v = (k: string, x: unknown) => (x == null ? '–' : k === 'status' ? st[String(x)] : k.endsWith('_at') ? `${clock(String(x))}` : String(x));
  return <ol className="small space-y-2.5 rounded-xl bg-fill p-3">{list.map((h) => <li key={h.id}><b>{h.who || '–'}</b> <span className="num text-muted">{fmtDay(dayOf(h.at), loc, { day: 'numeric', month: 'short' })} {clock(h.at)}</span>
    {h.what === 'insert' ? <div>{t('Oppretta', 'Opprettet', 'Created')}: {v('started_at', h.new?.started_at)}{h.new?.ended_at ? '–' + v('ended_at', h.new.ended_at) : ''}</div> : Object.keys(lab).filter((k) => h.new && k in h.new).map((k) => <div key={k}>{lab[k]}: {v(k, h.old?.[k])} → {v(k, h.new![k])}</div>)}{h.reason && <div className="text-muted">«{h.reason}»</div>}</li>)}</ol>;
}
