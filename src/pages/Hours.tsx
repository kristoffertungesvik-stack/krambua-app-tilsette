import { useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import { entries, useApp, useLoad } from '../lib/app';
import { useI18n, type T } from '../lib/i18n';
import { add, addDays, at, cap, clock, dayOf, fmtDay, hm, monthRange, sum, ZERO, type Sum } from '../lib/time';
import type { Entry } from '../lib/types';
import { Empty, Failed, GeoPill, Head, Note, Skeleton, StatusPill } from '../ui/ui';
import { EntrySheet, type Draft } from '../ui/EntrySheet';
import { History } from '../ui/History';

export function MonthNav({ day, set }: { day: string; set: (d: string) => void }) {
  const { t } = useI18n(); const [a, b] = monthRange(day);
  return <div className="flex gap-1.5"><button className="btn sm !px-0 w-11" aria-label={t('Førre månad', 'Forrige måned', 'Previous month')} onClick={() => set(monthRange(addDays(a, -1))[0])}><ChevronLeft size={20} /></button><button className="btn sm !px-0 w-11" aria-label={t('Neste månad', 'Neste måned', 'Next month')} disabled={b > dayOf(Date.now())} onClick={() => set(b)}><ChevronRight size={20} /></button></div>;
}
export const sumParts = (s: Sum, t: T): [string, number][] => ([[t('Kveld og natt', 'Kveld og natt', 'Evening and night'), s.evening], [t('Laurdag', 'Lørdag', 'Saturday'), s.saturday], [t('Sundag', 'Søndag', 'Sunday'), s.sunday], [t('Heilagdag', 'Helligdag', 'Public holiday'), s.holiday], [t('Pause', 'Pause', 'Breaks'), s.breaks]] as [string, number][]).filter(([, n]) => n >= 0.5);

export function EntryRow({ e, name, onEdit, left }: { e: Entry; name?: string; onEdit?: () => void; left?: React.ReactNode }) {
  const { t, loc } = useI18n(); const { org } = useApp(); const [open, setOpen] = useState(false);
  return <li><div className="flex items-stretch">{left}<button className="row !items-start" aria-expanded={open} onClick={() => setOpen(!open)}>
    <span className="min-w-0 flex-1"><span className="block font-semibold">{name ?? cap(fmtDay(dayOf(e.started_at), loc, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>
      <span className="num block text-muted">{name && <><span className="whitespace-nowrap">{cap(fmtDay(dayOf(e.started_at), loc, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>{' '}</>}<span className="whitespace-nowrap">{clock(e.started_at)}–{e.ended_at ? clock(e.ended_at) : ''}</span></span>
      <span className="mt-1.5 flex flex-wrap gap-1.5"><StatusPill s={e.status} />{e.source === 'manual' && <span className="pill">{t('Ført manuelt', 'Ført manuelt', 'Entered manually')}</span>}{e.source === 'clock' && e.edited && <span className="pill">{t('Retta', 'Rettet', 'Corrected')}</span>}{e.self_approved && <span className="pill">{t('Sjølvgodkjent', 'Selvgodkjent', 'Self-approved')}</span>}{name && (e.geo_in === 'outside' || e.geo_out === 'outside') && <span className="pill bad">{t('Utanfor området', 'Utenfor området', 'Outside the area')}</span>}</span></span>
    <b className="num whitespace-nowrap pt-0.5">{hm(sum(e, org).total, t('t', 't', 'h'))}</b></button></div>
    {open && <div className="space-y-3 px-4 pb-4">
      {e.status === 'rejected' && e.decision_comment && <Note kind="bad">{e.decision_comment}</Note>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[.9375rem]">{sumParts(sum(e, org), t).map(([l, n]) => <div key={l} className="contents"><dt className="text-muted">{l}</dt><dd className="num">{hm(n, t('t', 't', 'h'))}</dd></div>)}{e.note && <><dt className="text-muted">{t('Merknad', 'Merknad', 'Note')}</dt><dd>{e.note}</dd></>}</dl>
      <div className="flex flex-wrap gap-1.5"><GeoPill g={e.geo_in} what={t('Inn', 'Inn', 'In')} /><GeoPill g={e.geo_out} what={t('Ut', 'Ut', 'Out')} /></div>
      <History id={e.id} />
      {onEdit && (e.ended_at || name) && e.status !== 'locked' && <button className="btn sm" onClick={onEdit}><Pencil size={16} />{t('Rett timane', 'Rett timene', 'Correct hours')}</button>}
    </div>}</li>;
}

export function Hours() {
  const { t, loc } = useI18n(); const { org, me } = useApp(); const [day, setDay] = useState(monthRange(dayOf(Date.now()))[0]); const [fix, setFix] = useState<Draft | null>(null); const [a, b] = monthRange(day), h = t('t', 't', 'h');
  const q = useLoad(`hours:${me.id}:${a}`, () => entries(org.id, at(a, '00:00'), at(b, '00:00'), me.id)); const es = [...(q.data ?? [])].reverse(); const tot = es.filter((e) => e.status !== 'rejected').reduce((n, e) => add(n, sum(e, org)), ZERO);
  return <><Head title={t('Timane mine', 'Timene mine', 'My hours')} sub={cap(fmtDay(a, loc, { month: 'long', year: 'numeric' }))} right={<MonthNav day={day} set={setDay} />} />
    {q.error && !q.data ? <Failed error={q.error} retry={q.reload} /> : !q.data ? <Skeleton h={300} /> : <div className="grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <div className="space-y-3"><div className="card p-5"><p className="text-muted">{t('Til saman', 'Til sammen', 'In total')}</p><p className="num text-[2.6rem] font-bold leading-tight tracking-[-.03em]">{hm(tot.total, h)}</p>
        {sumParts(tot, t).length > 0 && <dl className="mt-3 space-y-1.5 border-t border-line pt-3">{sumParts(tot, t).map(([l, n]) => <div key={l} className="flex justify-between"><dt className="text-muted">{l}</dt><dd className="num font-medium">{hm(n, h)}</dd></div>)}</dl>}
        {org.use_breaks && <p className="small mt-3 text-muted">{org.breaks_paid ? t('Pausar er medrekna i arbeidstida.', 'Pauser er medregnet i arbeidstiden.', 'Breaks count as working time.') : t('Pausar er trekte frå.', 'Pauser er trukket fra.', 'Breaks are deducted.')}</p>}</div>
        <button className="btn w-full" onClick={() => setFix({})}><Plus size={19} />{t('Gløymde du å stemple? Før timar', 'Glemte du å stemple? Før timer', 'Forgot to clock? Enter hours')}</button></div>
      {es.length ? <ul className="card rows">{es.map((e) => <EntryRow key={e.id} e={e} onEdit={e.status === 'submitted' || e.status === 'rejected' ? () => setFix({ entry: e }) : undefined} />)}</ul> : <Empty>{t('Ingen timar denne månaden.', 'Ingen timer denne måneden.', 'No hours this month.')}</Empty>}</div>}
    <EntrySheet draft={fix} onClose={() => setFix(null)} /></>;
}
