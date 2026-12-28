import { at, clock, dayOf, addDays } from '../lib/time';
import type { Entry, Shift } from '../lib/types';

/**
 * Vaktlinja: planlagd vakt som lyst spor, faktisk arbeid som grøn strek, pause som opning, og ein strek for no.
 * Same teikning på heimeskjermen og i kontrollpanelet, så alle les henne likt.
 */
export function Timeline({ shift, entries, now, from, to, labels = false }: { shift?: Shift | null; entries: Entry[]; now: number; from: number; to: number; labels?: boolean }) {
  const x = (ms: number) => Math.min(100, Math.max(0, ((ms - from) / (to - from)) * 100));
  const bar = (a: number, b: number) => ({ left: x(a) + '%', width: Math.max(0.6, x(b) - x(a)) + '%' });
  return <div aria-hidden><div className="relative h-3">
    <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
    {shift && <div className="absolute inset-y-0 rounded-full" style={{ ...bar(Date.parse(shift.starts_at), Date.parse(shift.ends_at)), background: 'var(--fill2)' }} />}
    {entries.map((e) => <div key={e.id} className="absolute inset-y-0 overflow-hidden rounded-full" style={{ ...bar(Date.parse(e.started_at), e.ended_at ? Date.parse(e.ended_at) : now), background: 'var(--green)' }} />)}
    {entries.flatMap((e) => e.breaks.map((b) => <div key={b.id} className="absolute inset-y-0" style={{ ...bar(Date.parse(b.started_at), b.ended_at ? Date.parse(b.ended_at) : now), background: 'var(--orange-soft)', borderInline: '1.5px solid var(--surface)' }} />))}
    {now > from && now < to && <div className="absolute -inset-y-1 w-[2.5px] rounded-full bg-ink" style={{ left: `calc(${x(now)}% - 1px)` }} />}
  </div>{labels && <div className="small num mt-1.5 flex justify-between text-muted"><span>{clock(from)}</span><span>{clock(to)}</span></div>}</div>;
}
/** Tidsrom som får plass til alt: vakta og det som er stempla */
export function span(shifts: Shift[], entries: Entry[], now: number): [number, number] {
  const a = [...shifts.map((s) => Date.parse(s.starts_at)), ...entries.map((e) => Date.parse(e.started_at))], b = [...shifts.map((s) => Date.parse(s.ends_at)), ...entries.map((e) => (e.ended_at ? Date.parse(e.ended_at) : now))];
  if (!a.length) { const d = dayOf(now); return [+at(d, '08:00'), +at(addDays(d, 1), '00:00')]; }
  return [Math.min(...a), Math.max(...b, Math.min(...a) + 36e5)];
}
