import type { Entry, Org } from './types';
export const TZ = 'Europe/Oslo';
const HOUR = 36e5, MIN = 6e4;

const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/** Norsk klokketid for eit tidspunkt: ['2026-12-28','14:05'] */
export function local(d: Date | string | number): [string, string] {
  const p = Object.fromEntries(parts.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return [`${p.year}-${p.month}-${p.day}`, `${p.hour}:${p.minute}`];
}
export const dayOf = (d: Date | string | number) => local(d)[0];
/** Norsk dato + klokkeslett → tidspunkt. Taklar sommar- og vintertid. */
export function at(day: string, time: string): Date {
  const want = Date.parse(`${day}T${time.slice(0, 5)}:00Z`);
  let x = want;
  for (let i = 0; i < 2; i++) { const [d, h] = local(x); x += want - Date.parse(`${d}T${h}:00Z`); }
  return new Date(x);
}
export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** 1 = måndag … 7 = sundag */
export const weekday = (day: string) => new Date(day + 'T12:00:00Z').getUTCDay() || 7;
export const monday = (day: string) => addDays(day, 1 - weekday(day));
export function weekNo(day: string): number { const th = addDays(monday(day), 3); return Math.floor((Date.parse(th) - Date.parse(th.slice(0, 4) + '-01-01')) / 864e5 / 7) + 1; }
export const monthRange = (day: string): [string, string] => { const [y, m] = day.split('-').map(Number); return [`${day.slice(0, 7)}-01`, m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`]; };

/** Norske heilagdagar: lovfeste høgtidsdagar pluss 1. og 17. mai */
export function holidays(year: number): Set<string> {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = `${year}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
  return new Set([`${year}-01-01`, `${year}-05-01`, `${year}-05-17`, `${year}-12-25`, `${year}-12-26`, ...[-3, -2, 0, 1, 39, 49, 50].map((n) => addDays(easter, n))]);
}
export const isHoliday = (day: string) => holidays(+day.slice(0, 4)).has(day);

type Span = [number, number];
const len = (s: Span[]) => s.reduce((n, [a, b]) => n + b - a, 0);
const cut = (spans: Span[], [x, y]: Span): Span[] => spans.map(([a, b]) => [Math.max(a, x), Math.min(b, y)] as Span).filter(([a, b]) => b > a);
const minus = (spans: Span[], [x, y]: Span): Span[] => spans.flatMap(([a, b]) => ([[a, Math.min(b, x)], [Math.max(a, y), b]] as Span[]).filter(([p, q]) => q > p));

export interface Sum { total: number; evening: number; saturday: number; sunday: number; holiday: number; breaks: number }
export const ZERO: Sum = { total: 0, evening: 0, saturday: 0, sunday: 0, holiday: 0, breaks: 0 };
export const add = (a: Sum, b: Sum): Sum => ({ total: a.total + b.total, evening: a.evening + b.evening, saturday: a.saturday + b.saturday, sunday: a.sunday + b.sunday, holiday: a.holiday + b.holiday, breaks: a.breaks + b.breaks });

/**
 * Minutt for éi føring. Kveld, laurdag, sundag og heilagdag er «av dette» og kan overlappe kvarandre; dei er ikkje lønssatsar.
 * Kveld/natt går frå innstillinga (t.d. 18:00) til 06:00. Manuell pause har ikkje klokkeslett, og blir berre trekt frå totalen.
 */
export function sum(e: Pick<Entry, 'started_at' | 'ended_at' | 'breaks' | 'manual_break_min'>, org: Pick<Org, 'breaks_paid' | 'evening_from'>, now = Date.now()): Sum {
  const s = Date.parse(e.started_at), end = e.ended_at ? Date.parse(e.ended_at) : Math.max(now, s);
  let work: Span[] = [[s, end]], brk = e.manual_break_min * MIN;
  for (const b of e.breaks) { const x: Span = [Date.parse(b.started_at), b.ended_at ? Date.parse(b.ended_at) : end]; brk += len(cut([[s, end]], x)); if (!org.breaks_paid) work = minus(work, x); }
  const r = { ...ZERO, breaks: brk / MIN, total: Math.max(0, len(work) - (org.breaks_paid ? 0 : e.manual_break_min * MIN)) / MIN };
  for (let d = dayOf(s); ; d = addDays(d, 1)) {
    const d0 = +at(d, '00:00'), d1 = +at(addDays(d, 1), '00:00');
    if (d0 >= end) break;
    const day = cut(work, [d0, d1]), n = len(day) / MIN;
    r.evening += (len(cut(day, [d0, +at(d, '06:00')])) + len(cut(day, [+at(d, org.evening_from), d1]))) / MIN;
    if (weekday(d) === 6) r.saturday += n;
    if (weekday(d) === 7) r.sunday += n;
    if (isHoliday(d)) r.holiday += n;
  }
  return r;
}

export const clock = (d: Date | string | number) => local(d)[1];
export const hm = (min: number, h = 't') => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} ${h}${m % 60 ? ` ${m % 60} min` : ''}`; };
export const hms = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':'); };
export const decimal = (min: number) => (min / 60).toFixed(2).replace('.', ',');
const NN = { wd: ['sundag', 'måndag', 'tysdag', 'onsdag', 'torsdag', 'fredag', 'laurdag'], m: ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'], ms: ['jan.', 'feb.', 'mars', 'april', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'] };
/** Dato som tekst. Nynorsk er skrive ut her, for mange nettlesarar viser bokmål når dei blir spurde om nynorsk. */
export const fmtDay = (day: string, loc: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }): string => {
  if (loc !== 'nn-NO') return new Intl.DateTimeFormat(loc, { ...o, timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
  const [y, m, d] = day.split('-').map(Number), w = NN.wd[weekday(day) % 7];
  return [o.weekday && (o.weekday === 'short' ? w.slice(0, 3) + (o.day ? '.' : '') : w), o.day && d + '.', o.month && (o.month === 'short' ? NN.ms : NN.m)[m - 1], o.year && y].filter(Boolean).join(' ');
};
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export { HOUR, MIN };
