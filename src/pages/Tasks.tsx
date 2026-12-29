import { Check, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { mutate, refresh, useApp, useLoad, useNow } from '../lib/app';
import { errorText, useI18n } from '../lib/i18n';
import { rows, rpc, sb } from '../lib/supabase';
import { addDays, at, cap, clock, dayOf, fmtDay, local, weekday } from '../lib/time';
import type { Done, Entry, Shift, Task } from '../lib/types';
import { Empty, Failed, Head, Skeleton, spring, useToast } from '../ui/ui';
import { pick, useMine } from './Clock';

export type Part = 'day' | 'evening';
/** Kva del av dagen ei vakt dekkjer. Skiljet er kl. 15, som i den gamle appen («dag» og «kveld»). */
export function partsOf(s: { starts_at: string; ends_at: string }): Part[] {
  const [, a] = local(s.starts_at), noon = +at(dayOf(s.starts_at), '15:00'); const r: Part[] = [];
  if (a < '14:00') r.push('day'); if (Date.parse(s.ends_at) > noon + 60 * 6e4) r.push('evening'); return r;
}
type Data = { tasks: Task[]; done: Done[]; shifts: Shift[] };
export function useTaskData() {
  const { org } = useApp(); const day = dayOf(Date.now());
  return useLoad<Data>('tasks:' + org.id + day, async () => {
    const [tasks, done, shifts] = await Promise.all([
      rows<Task[]>(sb.from('tasks').select('id,title,detail,weekday,part,important,cleaning,sort').eq('active', true).in('weekday', [0, weekday(day)]).order('sort')),
      rows<Done[]>(sb.from('task_completions').select('id,task_id,title,day,member_id,done_by_name,completed_at').eq('day', day)),
      rows<Shift[]>(sb.from('shifts').select('id,member_id,starts_at,ends_at,note,published').eq('organization_id', org.id).gte('starts_at', at(day, '00:00').toISOString()).lt('starts_at', at(addDays(day, 1), '00:00').toISOString()).order('starts_at')),
    ]); return { tasks, done, shifts };
  }, 30_000);
}
const doneMap = (d?: Data) => new Map((d?.done ?? []).map((x) => [x.task_id, x]));
export function useTasks(open: Entry | null, shift?: Shift | null) {
  const d = useTaskData().data; const span = open ? { starts_at: open.started_at, ends_at: open.ended_at ?? new Date().toISOString() } : shift;
  const parts = span ? new Set([...partsOf(span), ...(shift ? partsOf(shift) : [])]) : null; const done = doneMap(d);
  return { left: d ? d.tasks.filter((x) => (!x.part || !parts || parts.has(x.part)) && !done.has(x.id)) : [] };
}
/** Kva vakt eg skal sjå først: mi eiga, elles den som er i gang no */
export function usePart(): Part {
  const now = useNow(60_000), m = useMine().data; const p = m && pick(m, now); const mine = p?.shift ? partsOf(p.shift) : p?.open ? partsOf({ starts_at: p.open.started_at, ends_at: new Date(now).toISOString() }) : [];
  const clockSays: Part = local(now)[1] < '15:00' ? 'day' : 'evening'; return mine.length === 1 ? mine[0] : clockSays;
}
const order = (list: Task[], done: Map<string | null, Done>) => [...list].sort((a, b) => +done.has(a.id) - +done.has(b.id) || +b.important - +a.important || a.sort - b.sort);

export function Ring({ n, of, size = 58 }: { n: number; of: number; size?: number }) {
  const r = (size - 7) / 2, c = 2 * Math.PI * r, all = of > 0 && n === of;
  return <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}><svg width={size} height={size} className="-rotate-90" aria-hidden><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill2)" strokeWidth={7} />
    <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--green)" strokeWidth={7} strokeLinecap="round" strokeDasharray={c} initial={false} animate={{ strokeDashoffset: c * (1 - (of ? n / of : 0)), opacity: n ? 1 : 0 }} transition={spring} /></svg>
    <span className="num absolute text-[.95rem] font-bold">{all ? <Check size={24} strokeWidth={3} style={{ color: 'var(--green-ink)' }} /> : of - n}</span></span>;
}

export function TaskRow({ x, f }: { x: Task; f?: Done }) {
  const { t } = useI18n(); const { org, me } = useApp(); const toast = useToast();
  const flip = async () => {
    try { navigator.vibrate?.(8); } catch { /* */ }
    // krysset kjem med ein gong; serveren får det i bakgrunnen
    mutate<Data>('tasks:', (d) => ({ ...d, done: f ? d.done.filter((y) => y.task_id !== x.id) : [...d.done, { id: 'ny' + x.id, task_id: x.id, title: x.title, day: dayOf(Date.now()), member_id: me.id, done_by_name: me.display_name, completed_at: new Date().toISOString() }] }));
    try { await rpc(f ? 'undo_task' : 'complete_task', { p_org: org.id, p_task: x.id }); } catch (e) { toast(errorText(e, t), true); } refresh('tasks:');
  };
  return <li><button className="row !min-h-[60px]" role="checkbox" aria-checked={!!f} disabled={!!f && f.member_id !== me.id} onClick={flip}>
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-white transition-colors duration-150" style={f ? { background: 'var(--green)', borderColor: 'var(--green)' } : { borderColor: 'var(--muted)' }}>{f && <Check size={17} strokeWidth={3.2} />}</span>
    <span className="min-w-0 flex-1"><span className={f ? 'text-muted line-through decoration-1' : 'text-[1.0625rem] font-medium'}>{x.title}</span>{x.important && !f && <span className="pill bad ml-2 align-middle">{t('Viktig', 'Viktig', 'Important')}</span>}{f ? <span className="small num block text-muted">{f.done_by_name.split(' ')[0]} {clock(f.completed_at)}</span> : x.detail && <span className="small block whitespace-pre-line text-muted">{x.detail}</span>}</span></button></li>;
}
const partName = (p: Part, t: ReturnType<typeof useI18n>['t']) => (p === 'day' ? t('Dagvakt', 'Dagvakt', 'Day shift') : t('Kveldsvakt', 'Kveldsvakt', 'Evening shift'));

/** Eige kort på heimskjermen: det som står att på vakta di */
export function TodoCard({ go }: { go: (p: string) => void }) {
  const { t } = useI18n(); const d = useTaskData().data, part = usePart(); if (!d) return <Skeleton h={220} />; const done = doneMap(d);
  const list = d.tasks.filter((x) => !x.part || x.part === part); if (!list.length) return null; const n = list.filter((x) => done.has(x.id)).length, left = order(list, done).filter((x) => !done.has(x.id));
  return <section className="card mb-6 overflow-hidden"><button className="row !px-5 !py-4" onClick={() => go('gjeremal')}><Ring n={n} of={list.length} /><span className="min-w-0 flex-1"><span className="block text-xl font-bold tracking-tight">{t('Gjeremål', 'Gjøremål', 'To do')}</span><span className="block text-muted">{partName(part, t)} · {left.length ? `${left.length} ${t('står att', 'gjenstår', 'left')}` : t('alt er gjort', 'alt er gjort', 'all done')}</span></span><ChevronRight size={20} className="text-muted" /></button>
    {left.length > 0 && <ul className="rows border-t border-line [&>*]:!rounded-none">{left.slice(0, 4).map((x) => <TaskRow key={x.id} x={x} />)}</ul>}
    {left.length > 4 && <button className="row justify-center border-t border-line font-semibold" onClick={() => go('gjeremal')}>{t('Sjå alle', 'Se alle', 'See all')} {left.length}</button>}</section>;
}

/** Dagens gjeremål, delt på vakt */
export function Todo() {
  const { t, loc } = useI18n(); const { me, members } = useApp(); const q = useTaskData(), first = usePart(); const [sel, setSel] = useState<Part | null>(null); const part = sel ?? first, d = q.data;
  const head = <Head title={t('Gjeremål', 'Gjøremål', 'To do')} sub={cap(fmtDay(dayOf(Date.now()), loc))} />; if (!d) return <>{head}{q.error ? <Failed error={q.error} retry={q.reload} /> : <Skeleton h={420} />}</>;
  const done = doneMap(d); const of = (p: Part | null) => order(d.tasks.filter((x) => x.part === p), done); const cnt = (l: Task[]) => l.filter((x) => done.has(x.id)).length; const shared = of(null);
  const block = (title: string, list: Task[]) => list.length > 0 && <section className="mb-6"><div className="mb-2 flex items-baseline justify-between px-1"><h2 className="h2">{title}</h2><span className="num text-muted">{cnt(list)} {t('av', 'av', 'of')} {list.length}</span></div><ul className="card rows">{list.map((x) => <TaskRow key={x.id} x={x} f={done.get(x.id)} />)}</ul></section>;
  return <>{head}<div className="mb-6 grid grid-cols-2 gap-3" role="group" aria-label={t('Vel vakt', 'Velg vakt', 'Choose shift')}>{(['day', 'evening'] as Part[]).map((p) => { const l = of(p), ss = d.shifts.filter((s) => s.member_id && partsOf(s).includes(p)); return <button key={p} aria-pressed={p === part} onClick={() => setSel(p)} className="card press flex flex-col items-start gap-3 p-4 text-left" style={p === part ? { boxShadow: 'inset 0 0 0 2.5px var(--ink)' } : { opacity: 0.72 }}>
      <Ring n={cnt(l)} of={l.length} /><span className="min-w-0 max-w-full"><span className="block text-[1.0625rem] font-bold">{partName(p, t)}</span><span className="small block truncate text-muted">{ss.length ? ss.map((s) => (s.member_id === me.id ? t('Deg', 'Deg', 'You') : members.find((m) => m.id === s.member_id)?.display_name.split(' ')[0])).join(', ') : t('Ingen sett opp', 'Ingen satt opp', 'Nobody scheduled')}</span></span></button>; })}</div>
    {block(partName(part, t), of(part))}{block(t('Heile dagen', 'Hele dagen', 'All day'), shared)}{!of(part).length && !shared.length && <Empty>{t('Ingen gjeremål på denne vakta.', 'Ingen gjøremål på denne vakten.', 'Nothing to do on this shift.')}</Empty>}</>;
}
