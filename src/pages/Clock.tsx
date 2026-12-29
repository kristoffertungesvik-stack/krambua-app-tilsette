import { useState } from 'react';
import { Coffee, LogIn, LogOut, MapPin, Play } from 'lucide-react';
import { entries, mutate, position, refresh, useApp, useLoad, useNow } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, rpc, sb } from '../lib/supabase';
import { addDays, at, clock, dayOf, hm, hms, sum } from '../lib/time';
import type { Shift } from '../lib/types';
import { Confirm, Note, Sheet, useAct } from '../ui/ui';
import { span, Timeline } from '../ui/Timeline';
import { EntrySheet, type Draft } from '../ui/EntrySheet';
import { useTasks } from './Tasks';

export function useMine() {
  const { org, me } = useApp(); const day = dayOf(Date.now());
  return useLoad('mine:' + me.id + day, async () => {
    const [es, shifts] = await Promise.all([
      entries(org.id, at(addDays(day, -2), '00:00'), at(addDays(day, 1), '00:00'), me.id),
      rows<Shift[]>(sb.from('shifts').select('id,member_id,starts_at,ends_at,note,published').eq('member_id', me.id).gt('ends_at', at(day, '00:00').toISOString()).order('starts_at').limit(8)),
    ]);
    return { es, shifts };
  }, 60_000);
}
export type Mine = NonNullable<ReturnType<typeof useMine>['data']>;

export const pick = (m: Mine, now: number) => {
  const day = dayOf(now), open = m.es.find((e) => !e.ended_at) ?? null;
  const shift = (open && m.shifts.find((s) => s.id === open.shift_id)) || m.shifts.find((s) => Date.parse(s.ends_at) > now && (dayOf(s.starts_at) === day || Date.parse(s.starts_at) < now)) || m.shifts.find((s) => dayOf(s.starts_at) === day) || null;
  const today = m.es.filter((e) => dayOf(e.started_at) === day || !e.ended_at);
  return { open, shift, today, next: m.shifts.filter((s) => Date.parse(s.starts_at) > now && s.id !== shift?.id) };
};

export function ClockCard({ mine }: { mine: Mine }) {
  const { t } = useI18n(); const { org, me } = useApp(); const now = useNow(); const [busy, run] = useAct();
  const [early, setEarly] = useState(false); const [out, setOut] = useState(false); const [fix, setFix] = useState<Draft | null>(null);
  const { open, shift, today } = pick(mine, now); const pause = open?.breaks.find((b) => !b.ended_at);
  const h = t('t', 't', 'h'), left = useTasks(open, shift).left;
  const args = async () => ({ p_org: org.id, ...(org.gps_enabled ? await position() : {}) });
  // vis endringa med ein gong; går det ikkje, hentar me fasiten att og seier frå
  const show = (fn: string) => mutate<Mine>('mine:', (d) => { const t = new Date().toISOString(); return { ...d, es: fn === 'clock_in' ? [...d.es, { id: 'ny', member_id: me.id, shift_id: shift?.id ?? null, started_at: t, ended_at: null, manual_break_min: 0, status: 'open', source: 'clock', geo_in: 'off', geo_out: null, note: null, edited: false, decision_comment: null, decided_at: null, decided_by: null, self_approved: false, breaks: [] }] : fn === 'clock_out' ? d.es.map((e) => (e.ended_at ? e : { ...e, ended_at: t, status: 'submitted' as const })) : d.es }; });
  const act = (fn: string, ok: string, withPos = false) => run(async () => { try { navigator.vibrate?.(12); } catch { /* */ } const a = withPos ? await args() : { p_org: org.id }; show(fn); try { await rpc(fn, a); } finally { refresh(); } }, ok);
  const doIn = () => { setEarly(false); act('clock_in', t('Du er stempla inn', 'Du er stemplet inn', 'You are clocked in'), true); };
  const minsTo = shift ? (Date.parse(shift.starts_at) - now) / 6e4 : 0;
  const doOut = () => { const n = hm(sum(open!, org).total, h); setOut(false); act('clock_out', t(`Takk for i dag! Du jobba ${n}.`, `Takk for i dag! Du jobbet ${n}.`, `Thank you! You worked ${n}.`), true); };
  const worked = open ? sum(open, org, now) : null; const [a, b] = span(shift ? [shift] : [], today, now);
  const late = open && shift && now > Date.parse(shift.ends_at) + 45 * 6e4, long = open && now - Date.parse(open.started_at) > 12 * 36e5;
  return <div className="card p-5">
    {open ? <>
      <div className="flex items-center justify-between gap-2"><span className={'pill ' + (pause ? 'wait' : 'ok')}>{pause ? t('Pause', 'Pause', 'On break') : t('På jobb', 'På jobb', 'At work')}</span><span className="small num text-muted">{t('Inn', 'Inn', 'In')} {clock(open.started_at)}</span></div>
      <div className="num mb-1 mt-3 text-center text-[3.6rem] font-bold leading-none tracking-[-.035em]" role="timer" aria-label={hm(worked!.total, h)}>{hms(pause ? now - Date.parse(pause.started_at) : now - Date.parse(open.started_at))}</div>
      <p className="mb-4 text-center text-muted">{pause ? t('pause sidan', 'pause siden', 'on break since') + ' ' + clock(pause.started_at) : worked!.breaks >= 0.5 ? `${hm(worked!.breaks, h)} ${t('pause i dag', 'pause i dag', 'break today')}` : t('sidan du stempla inn', 'siden du stemplet inn', 'since you clocked in')}</p>
      <Timeline shift={shift} entries={today} now={now} from={a} to={b} labels />
      {(late || long) && <div className="mt-4"><Note kind="wait">{t('Gløymde du å stemple ut?', 'Glemte du å stemple ut?', 'Did you forget to clock out?')} <button className="font-bold underline underline-offset-2" onClick={() => setFix({ entry: open, end: shift && late ? clock(shift.ends_at) : '' })}>{t('Rett sluttida', 'Rett sluttiden', 'Correct the end time')}</button></Note></div>}
      <div className={'mt-5 grid gap-3 ' + (org.use_breaks || pause ? 'grid-cols-2' : '')}>
        {!org.use_breaks && !pause ? null : pause ? <button className="btn go !min-h-[60px] whitespace-nowrap !px-2" disabled={busy} onClick={() => act('end_break', t('Pausen er slutt', 'Pausen er slutt', 'Break ended'))}><Play size={20} />{t('Avslutt pause', 'Avslutt pause', 'End break')}</button>
          : <button className="btn !min-h-[60px] whitespace-nowrap !px-2" disabled={busy} onClick={() => act('start_break', t('God pause!', 'God pause!', 'Enjoy your break!'))}><Coffee size={20} />{t('Start pause', 'Start pause', 'Start break')}</button>}
        <button className="btn ink !min-h-[60px] whitespace-nowrap !px-2" disabled={busy} onClick={() => (left.length ? setOut(true) : doOut())}><LogOut size={20} />{t('Stemple ut', 'Stemple ut', 'Clock out')}</button></div>
    </> : <>
      <p className="text-muted">{shift ? t('Vakta di i dag', 'Vakten din i dag', 'Your shift today') : t('Inga vakt sett opp i dag', 'Ingen vakt satt opp i dag', 'No shift scheduled today')}</p>
      {shift && <><div className="num mb-1 mt-1 text-[2.6rem] font-bold leading-tight tracking-[-.03em]">{clock(shift.starts_at)}–{clock(shift.ends_at)}</div>{shift.note && <p className="mb-2">{shift.note}</p>}<div className="mt-3"><Timeline shift={shift} entries={today} now={now} from={a} to={b} /></div></>}
      <button className="press mt-5 flex min-h-[76px] w-full items-center justify-center gap-3 rounded-[22px] text-[1.3rem] font-bold text-white disabled:opacity-60" style={{ background: 'var(--green)' }} disabled={busy} onClick={() => (shift && minsTo > org.early_in_min ? setEarly(true) : doIn())}><LogIn size={25} strokeWidth={2.4} />{t('STEMPLE INN', 'STEMPLE INN', 'CLOCK IN')}</button>
    </>}
    {org.gps_enabled && <p className="small mt-3 flex gap-1.5 text-muted"><MapPin size={15} className="mt-px shrink-0" />{t('Telefonen spør om posisjon når du stemplar. Me lagrar berre om du var innanfor området, ikkje kvar du var. Du kan stemple utan.', 'Telefonen spør om posisjon når du stempler. Vi lagrer bare om du var innenfor området, ikke hvor du var. Du kan stemple uten.', 'Your phone asks for your position when you clock. We only store whether you were inside the area, not where you were. You can clock without it.')}</p>}
    <Confirm open={early} onClose={() => setEarly(false)} title={t('Du er tidleg ute', 'Du er tidlig ute', 'You are early')} text={shift && `${t('Vakta startar', 'Vakten starter', 'Your shift starts at')} ${clock(shift.starts_at)}. ${t('Stemple inn no berre om du faktisk byrjar å jobbe.', 'Stemple inn nå bare hvis du faktisk begynner å jobbe.', 'Only clock in now if you are actually starting work.')}`} yes={t('Stemple inn', 'Stemple inn', 'Clock in')} onYes={doIn} busy={busy} />
    <Sheet open={out} onClose={() => setOut(false)} title={t('Dette står att', 'Dette gjenstår', 'Still to do')}>
      <ul className="card rows mb-4">{left.map((x) => <li key={x.id} className="row"><span className="h-5 w-5 shrink-0 rounded-full border-2" style={{ borderColor: 'var(--muted)' }} />{x.title}</li>)}</ul>
      <p className="mb-4 text-muted">{t('Du kan stemple ut likevel. Timane dine blir ikkje påverka.', 'Du kan stemple ut likevel. Timene dine blir ikke påvirket.', 'You can still clock out. Your hours are not affected.')}</p>
      <div className="grid grid-cols-2 gap-3"><button className="btn" onClick={() => setOut(false)}>{t('Tilbake', 'Tilbake', 'Back')}</button><button className="btn ink" disabled={busy} onClick={doOut}>{t('Stemple ut', 'Stemple ut', 'Clock out')}</button></div></Sheet>
    <EntrySheet draft={fix} onClose={() => setFix(null)} />
  </div>;
}
