import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { refresh, useApp, useLoad } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, rpc, sb } from '../lib/supabase';
import { at, clock, dayOf, local, weekday } from '../lib/time';
import type { Done, Entry, Shift, Task } from '../lib/types';
import { spring, useAct } from '../ui/ui';

/** Kva del av dagen ei vakt dekkjer. Skiljet er kl. 15, som i den gamle appen («dag» og «kveld»). */
export function partsOf(s: { starts_at: string; ends_at: string }): ('day' | 'evening')[] {
  const [, a] = local(s.starts_at), noon = +at(dayOf(s.starts_at), '15:00'); const r: ('day' | 'evening')[] = [];
  if (a < '14:00') r.push('day'); if (Date.parse(s.ends_at) > noon + 60 * 6e4) r.push('evening'); return r;
}
export function useTaskData() {
  const { org } = useApp(); const day = dayOf(Date.now());
  return useLoad('tasks:' + org.id + day, async () => {
    const [tasks, done] = await Promise.all([
      rows<Task[]>(sb.from('tasks').select('id,title,detail,weekday,part,important,cleaning,sort').eq('active', true).in('weekday', [0, weekday(day)]).order('sort')),
      rows<Done[]>(sb.from('task_completions').select('id,task_id,title,day,member_id,done_by_name,completed_at').eq('day', day)),
    ]); return { tasks, done };
  }, 60_000);
}
export function useTasks(open: Entry | null, shift?: Shift | null) {
  const d = useTaskData().data; const span = open ? { starts_at: open.started_at, ends_at: open.ended_at ?? new Date().toISOString() } : shift;
  const parts = span ? new Set([...partsOf(span), ...(shift ? partsOf(shift) : [])]) : null;
  const tasks = (d?.tasks ?? []).filter((x) => !x.part || !parts || parts.has(x.part)); const done = new Map((d?.done ?? []).map((x) => [x.task_id, x]));
  return { tasks, done, left: d ? tasks.filter((x) => !done.has(x.id)) : [], ready: !!d };
}

export function TaskList({ open, shift }: { open: Entry | null; shift: Shift | null }) {
  const { t } = useI18n(); const { org, me } = useApp(); const { tasks, done, ready } = useTasks(open, shift); const [busy, run] = useAct(); const [all, setAll] = useState(false);
  if (!ready || !tasks.length) return null;
  const n = tasks.filter((x) => done.has(x.id)).length; const list = [...tasks.filter((x) => !done.has(x.id)).sort((a, b) => +b.important - +a.important || a.sort - b.sort), ...tasks.filter((x) => done.has(x.id))]; const show = all ? list : list.slice(0, 6);
  return <section className="mb-6"><div className="mb-2 flex items-baseline justify-between px-1"><h2 className="h2">{open || shift ? t('Oppgåver på vakta', 'Oppgaver på vakten', 'Tasks on your shift') : t('Oppgåver i dag', 'Oppgaver i dag', 'Tasks today')}</h2><span className="num text-muted">{n} {t('av', 'av', 'of')} {tasks.length}</span></div>
    <div className="card"><div className="px-4 pt-4"><div className="h-1.5 overflow-hidden rounded-full bg-fill"><motion.div className="h-full origin-left rounded-full" style={{ background: 'var(--green)' }} initial={false} animate={{ scaleX: n / tasks.length }} transition={spring} /></div></div>
      <ul className="rows mt-2">{show.map((x) => { const f = done.get(x.id); return <li key={x.id}><button className="row !items-start" role="checkbox" aria-checked={!!f} disabled={busy || (!!f && f.member_id !== me.id)} onClick={() => run(async () => { await rpc(f ? 'undo_task' : 'complete_task', { p_org: org.id, p_task: x.id }); refresh(); })}>
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-white transition-colors duration-150" style={f ? { background: 'var(--green)', borderColor: 'var(--green)' } : { borderColor: 'var(--muted)' }}>{f && <Check size={15} strokeWidth={3.2} />}</span>
        <span className="min-w-0 flex-1"><span className={f ? 'text-muted' : 'font-medium'}>{x.title}</span>{x.important && !f && <span className="pill bad ml-2">{t('Viktig', 'Viktig', 'Important')}</span>}{f ? <span className="small num block text-muted">{f.done_by_name} {clock(f.completed_at)}</span> : x.detail && <span className="small block whitespace-pre-line text-muted">{x.detail}</span>}</span></button></li>; })}</ul>
      {list.length > 6 && <button className="row justify-center font-semibold" onClick={() => setAll(!all)}>{all ? t('Vis færre', 'Vis færre', 'Show fewer') : t('Vis alle', 'Vis alle', 'Show all') + ' ' + tasks.length}</button>}
    </div></section>;
}
