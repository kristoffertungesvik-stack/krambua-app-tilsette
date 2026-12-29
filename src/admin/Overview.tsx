import { useState } from 'react';
import { ChevronRight, FileText, Trash2 } from 'lucide-react';
import { entries, refresh, useApp, useLoad, useNow } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, sb } from '../lib/supabase';
import { addDays, at, cap, clock, dayOf, fmtDay, hm, monthRange } from '../lib/time';
import type { Entry, Shift } from '../lib/types';
import { Empty, Failed, Form, GeoPill, Head, Section, Skeleton, useAct } from '../ui/ui';
import { span, Timeline } from '../ui/Timeline';
import { AdminSwaps } from '../pages/Swaps';
import { Ring, useTaskData } from '../pages/Tasks';
import { exportMonth } from './month';

export type Sign = 'work' | 'break' | 'planned' | 'late' | 'noshow' | 'done' | 'forgot';
/** Kva som er status for éin person i dag. Rein funksjon, så han kan testast. */
export function judge(shift: Shift | null, es: Entry[], now: number, lateMin: number): { sign: Sign; lateBy: number; leftBy: number } {
  const first = es[0], open = es.find((e) => !e.ended_at), last = es[es.length - 1]; const s = shift && Date.parse(shift.starts_at), f = shift && Date.parse(shift.ends_at);
  const lateBy = s && first ? Math.max(0, Math.round((Date.parse(first.started_at) - s) / 6e4)) : 0, leftBy = f && last?.ended_at && !open ? Math.max(0, Math.round((f - Date.parse(last.ended_at)) / 6e4)) : 0;
  let sign: Sign;
  if (open) sign = (f && now > f + 45 * 6e4) || now - Date.parse(open.started_at) > 14 * 36e5 ? 'forgot' : open.breaks.some((b) => !b.ended_at) ? 'break' : 'work';
  else if (es.length) sign = 'done'; else sign = !s || now < s + lateMin * 6e4 ? 'planned' : now < s + 30 * 6e4 ? 'late' : 'noshow';
  return { sign, lateBy: lateBy > lateMin ? lateBy : 0, leftBy: leftBy > lateMin ? leftBy : 0 };
}

export function Overview({ go }: { go: (p: string) => void }) {
  const { t, loc } = useI18n(); const { org, members } = useApp(); const now = useNow(20_000); const day = dayOf(now); const h = t('t', 't', 'h');
  const q = useLoad('board:' + day, async () => {
    const [es, shifts, wait, ahead] = await Promise.all([
      entries(org.id, at(addDays(day, -2), '00:00'), at(addDays(day, 1), '00:00')),
      rows<Shift[]>(sb.from('shifts').select('id,member_id,starts_at,ends_at,note,published').eq('organization_id', org.id).gte('ends_at', at(day, '00:00').toISOString()).lt('starts_at', at(addDays(day, 1), '00:00').toISOString()).order('starts_at')),
      sb.from('time_entries').select('id', { count: 'exact', head: true }).eq('organization_id', org.id).eq('status', 'submitted').then((r) => { if (r.error) throw r.error; return r.count ?? 0; }),
      rows<Shift[]>(sb.from('shifts').select('id,member_id,starts_at,ends_at,note,published').eq('organization_id', org.id).gte('starts_at', at(addDays(day, 1), '00:00').toISOString()).order('starts_at').limit(6)),
    ]); return { es: es.filter((e) => !e.ended_at || dayOf(e.started_at) === day || dayOf(e.ended_at) === day), shifts, wait, ahead };
  }, 20_000);
  const tasks = useTaskData().data; const name = (id: string | null) => (id ? members.find((m) => m.id === id)?.display_name ?? '–' : t('Ledig vakt', 'Ledig vakt', 'Open shift'));
  if (!q.data) return <><Head title={t('Oversikt', 'Oversikt', 'Overview')} />{q.error ? <Failed error={q.error} retry={q.reload} /> : <Skeleton h={320} />}</>;
  const d = q.data; const [a, b] = span(d.shifts, d.es, now);
  const board = [...new Set([...d.shifts.map((s) => s.member_id), ...d.es.map((e) => e.member_id)])].flatMap((id) => {
    const ss = d.shifts.filter((s) => s.member_id === id), es = id ? d.es.filter((e) => e.member_id === id) : [];
    return (ss.length ? ss : [null]).map((s, i) => { const mine = ss.length < 2 ? es : es.filter((e) => e.shift_id === s!.id || (i === 0 && !ss.some((x) => x.id === e.shift_id))); return { key: (id ?? 'x') + (s?.id ?? i), id, s, es: mine, ...judge(s, mine, now, org.late_after_min) }; });
  }).sort((x, y) => (x.s ? Date.parse(x.s.starts_at) : 0) - (y.s ? Date.parse(y.s.starts_at) : 0));
  const live = d.es.filter((e) => !e.ended_at), pause = live.filter((e) => e.breaks.some((x) => !x.ended_at)).length, miss = board.filter((x) => x.id && (x.sign === 'late' || x.sign === 'noshow' || x.sign === 'forgot')).length;
  const pill: Record<Sign, [string, string]> = { work: ['ok', t('På jobb', 'På jobb', 'At work')], break: ['wait', t('Pause', 'Pause', 'On break')], planned: ['', t('Kjem seinare', 'Kommer senere', 'Later')], late: ['wait', t('Forsinka', 'Forsinket', 'Late')], noshow: ['bad', t('Ikkje stempla inn', 'Ikke stemplet inn', 'Not clocked in')], done: ['', t('Ferdig', 'Ferdig', 'Finished')], forgot: ['bad', t('Gløymt å stemple ut?', 'Glemt å stemple ut?', 'Forgot to clock out?')] };
  const undone = (tasks?.tasks ?? []).filter((x) => !tasks!.done.some((y) => y.task_id === x.id)); const due = undone.filter((x) => now > +at(day, x.part === 'day' ? '15:00' : '21:00'));
  return <><Head title={t('Oversikt', 'Oversikt', 'Overview')} sub={cap(fmtDay(day, loc))} />
    <div className={(org.use_breaks ? 'grid-cols-3' : 'grid-cols-2') + ' card mb-6 grid divide-x divide-line py-4 text-center'}>
      {([[live.length, t('på jobb no', 'på jobb nå', 'at work now'), 'var(--green-ink)'], [pause, t('på pause', 'på pause', 'on break'), 'var(--orange-ink)'], [miss, t('må sjekkast', 'må sjekkes', 'to check'), 'var(--red-ink)']] as [number, string, string][]).filter((_, i) => i !== 1 || org.use_breaks).map(([n, l, c]) => <div key={l}><div className="num text-[2rem] font-bold leading-tight tracking-tight" style={n ? { color: c } : undefined}>{n}</div><div className="small text-muted">{l}</div></div>)}</div>
    <AdminSwaps />{+day.slice(8) <= 7 && <button className="card press mb-6 flex min-h-[60px] w-full items-center gap-3 px-4 text-left" onClick={() => { exportMonth.start = monthRange(addDays(monthRange(day)[0], -1))[0]; go('timelister'); }}><FileText size={21} /><span className="flex-1 font-semibold">{t('Eksporter timane for', 'Eksporter timene for', 'Export hours for')} {fmtDay(addDays(monthRange(day)[0], -1), loc, { month: 'long' })}</span><ChevronRight size={19} className="text-muted" /></button>}
    {d.wait > 0 && <button className="card press mb-6 flex min-h-[60px] w-full items-center gap-3 px-4 text-left" onClick={() => go('timelister')}><span className="pill wait num !text-base">{d.wait}</span><span className="flex-1 font-semibold">{d.wait === 1 ? t('føring ventar på godkjenning', 'føring venter på godkjenning', 'entry awaits approval') : t('føringar ventar på godkjenning', 'føringer venter på godkjenning', 'entries await approval')}</span><ChevronRight size={19} className="text-muted" /></button>}
    <div className="grid items-start gap-x-6 min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"><div>
      <Section title={t('Folk i dag', 'Folk i dag', 'People today')}>{board.length ? <ul className="card rows">{board.map((x) => { const mine = (tasks?.done ?? []).filter((y) => y.member_id && y.member_id === x.id).length; return <li key={x.key} className="px-4 py-3.5">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="font-semibold">{name(x.id)}</div><div className="num text-[.9375rem] text-muted">{x.s ? `${t('Vakt', 'Vakt', 'Shift')} ${clock(x.s.starts_at)}–${clock(x.s.ends_at)}` : t('Utan oppsett vakt', 'Uten oppsatt vakt', 'No scheduled shift')}</div></div>{x.id ? <span className={'pill ' + pill[x.sign][0]}>{pill[x.sign][1]}</span> : <span className="pill wait">{t('Ledig', 'Ledig', 'Open')}</span>}</div>
        <div className="my-3"><Timeline shift={x.s} entries={x.es} now={now} from={a} to={b} /></div>
        <div className="flex flex-wrap gap-1.5">{x.es.map((e) => <span key={e.id} className="pill num">{t('Inn', 'Inn', 'In')} {clock(e.started_at)}{e.ended_at && ` · ${t('Ut', 'Ut', 'Out')} ${clock(e.ended_at)}`}</span>)}{x.lateBy > 0 && <span className="pill wait">{hm(x.lateBy, h)} {t('for seint', 'for sent', 'late')}</span>}{x.leftBy > 0 && <span className="pill wait">{t('Gjekk', 'Gikk', 'Left')} {hm(x.leftBy, h)} {t('før', 'før', 'early')}</span>}{x.es.map((e) => <span key={e.id + 'g'} className="contents"><GeoPill g={e.geo_in} what={t('Inn', 'Inn', 'In')} /><GeoPill g={e.geo_out} what={t('Ut', 'Ut', 'Out')} /></span>)}{mine > 0 && <span className="pill">{mine} {mine === 1 ? t('oppgåve gjort', 'oppgave gjort', 'task done') : t('oppgåver gjort', 'oppgaver gjort', 'tasks done')}</span>}</div></li>; })}</ul>
        : <Empty>{t('Ingen vakter eller stemplingar i dag.', 'Ingen vakter eller stemplinger i dag.', 'No shifts or clockings today.')}</Empty>}
        {board.length > 0 && <div className="small num mt-1.5 flex justify-between px-4 text-muted"><span>{clock(a)}</span><span>{clock(b)}</span></div>}</Section></div><div>
      {tasks && tasks.tasks.length > 0 && <Section title={t('Gjeremål per vakt', 'Gjøremål per vakt', 'To do per shift')}><div className="card rows">{([['day', t('Dagvakt', 'Dagvakt', 'Day shift')], ['evening', t('Kveldsvakt', 'Kveldsvakt', 'Evening shift')], [null, t('Heile dagen', 'Hele dagen', 'All day')]] as const).map(([p, l]) => { const l2 = tasks.tasks.filter((x) => x.part === p), n = l2.filter((x) => tasks.done.some((y) => y.task_id === x.id)).length, late = l2.filter((x) => due.includes(x)); return l2.length > 0 && <div key={l} className="row !items-start"><Ring n={n} of={l2.length} size={46} /><span className="min-w-0 flex-1"><span className="block font-semibold">{l}</span><span className="small block text-muted">{n} {t('av', 'av', 'of')} {l2.length} {t('gjort', 'gjort', 'done')}</span>{late.length > 0 && <span className="small mt-1 block" style={{ color: 'var(--orange-ink)' }}>{t('Ikkje gjort', 'Ikke gjort', 'Not done')}: {late.slice(0, 4).map((x) => x.title).join(', ')}{late.length > 4 && ` +${late.length - 4}`}</span>}</span></div>; })}</div></Section>}
      <Section title={t('Neste vakter', 'Neste vakter', 'Next shifts')}>{d.ahead.length ? <div className="card rows">{d.ahead.map((s) => <div key={s.id} className="row"><span className="min-w-0 flex-1"><span className="block">{name(s.member_id)}</span><span className="small text-muted">{cap(fmtDay(dayOf(s.starts_at), loc, { weekday: 'long', day: 'numeric', month: 'short' }))}</span></span><b className="num">{clock(s.starts_at)}–{clock(s.ends_at)}</b></div>)}</div> : <Empty>{t('Ingen vakter er lagde etter i dag.', 'Ingen vakter er lagt etter i dag.', 'No shifts planned after today.')}</Empty>}</Section>
      <News /></div></div></>;
}

function News() {
  const { t } = useI18n(); const { org } = useApp(); const [busy, run] = useAct(); const [txt, set] = useState('');
  const q = useLoad('news:admin', () => rows<{ id: string; body: string }[]>(sb.from('announcements').select('id,body').eq('organization_id', org.id).eq('active', true).order('created_at', { ascending: false })));
  return <Section title={t('Beskjed til alle', 'Beskjed til alle', 'Message to everyone')}><div className="card rows">{q.data?.map((x) => <div key={x.id} className="row !items-start"><p className="flex-1 whitespace-pre-line">{x.body}</p><button className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill" disabled={busy} aria-label={t('Fjern beskjeden', 'Fjern beskjeden', 'Remove message')} onClick={() => run(async () => { const { error } = await sb.from('announcements').delete().eq('id', x.id); if (error) throw error; refresh(); }, t('Beskjeden er fjerna', 'Beskjeden er fjernet', 'Message removed'))}><Trash2 size={18} /></button></div>)}
    <div className="p-4"><Form className="space-y-3" onSubmit={() => run(async () => { const { error } = await sb.from('announcements').insert({ organization_id: org.id, body: txt.trim() }); if (error) throw error; set(''); refresh(); }, t('Beskjeden ligg på heimskjermen til alle', 'Beskjeden ligger på hjemskjermen til alle', 'Shown on everyone’s home screen'))}><textarea className="field" aria-label={t('Beskjed', 'Beskjed', 'Message')} maxLength={1000} value={txt} onChange={(e) => set(e.target.value)} placeholder={t('Skriv ein beskjed som skal stå på heimskjermen', 'Skriv en beskjed som skal stå på hjemskjermen', 'Write a message for the home screen')} /><button className="btn sm w-full" disabled={busy || !txt.trim()}>{t('Legg ut', 'Legg ut', 'Post')}</button></Form></div></div></Section>;
}
