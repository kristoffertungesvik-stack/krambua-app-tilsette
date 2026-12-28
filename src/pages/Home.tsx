import { ChevronRight, Megaphone } from 'lucide-react';
import { entries, useApp, useLoad, useNow } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, sb } from '../lib/supabase';
import { add, addDays, at, cap, clock, dayOf, fmtDay, hm, local, monday, monthRange, sum, ZERO } from '../lib/time';
import { Empty, Failed, Head, Section, Skeleton } from '../ui/ui';
import { ClockCard, pick, useMine } from './Clock';
import { TaskList } from './Tasks';

export function useTotals() {
  const { org, me } = useApp(); const day = dayOf(Date.now());
  return useLoad('totals:' + me.id + day, async () => {
    const mon = monday(day), [m0, m1] = monthRange(day); const from = mon < m0 ? mon : m0;
    const es = await entries(org.id, at(from, '00:00'), at(m1 > addDays(mon, 7) ? m1 : addDays(mon, 7), '00:00'), me.id);
    const tot = (a: string, b: string) => es.filter((e) => { const d = dayOf(e.started_at); return e.status !== 'rejected' && d >= a && d < b; }).reduce((n, e) => add(n, sum(e, org)), ZERO).total;
    return { week: tot(mon, addDays(mon, 7)), month: tot(m0, m1), waiting: es.filter((e) => e.status === 'submitted').length, rejected: es.filter((e) => e.status === 'rejected').length };
  }, 60_000);
}

export function Home({ go }: { go: (p: string) => void }) {
  const { t, loc } = useI18n(); const { me } = useApp(); const now = useNow(30_000); const m = useMine(); const tot = useTotals().data;
  const news = useLoad('news', () => rows<{ id: string; body: string }[]>(sb.from('announcements').select('id,body').eq('active', true).order('created_at', { ascending: false }).limit(3))).data;
  const h = +local(now)[1].slice(0, 2), p = m.data && pick(m.data, now), hr = t('t', 't', 'h');
  const hello = h < 5 ? t('God natt', 'God natt', 'Good night') : h < 10 ? t('God morgon', 'God morgen', 'Good morning') : h < 18 ? t('God dag', 'God dag', 'Hello') : t('God kveld', 'God kveld', 'Good evening');
  return <><Head title={`${hello}, ${me.display_name.split(' ')[0]}`} sub={cap(fmtDay(dayOf(now), loc))} />
    <div className="grid items-start gap-x-6 min-[1100px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"><div>
      <div className="mb-6">{m.data ? <ClockCard mine={m.data} /> : m.error ? <Failed error={m.error} retry={m.reload} /> : <Skeleton h={250} />}</div>
      {p && <TaskList open={p.open} shift={p.shift} />}
    </div><div>
      {!!news?.length && <Section title={t('Viktig å vite', 'Viktig å vite', 'Good to know')}><div className="card rows">{news.map((x) => <div key={x.id} className="row !items-start"><Megaphone size={19} className="mt-0.5 shrink-0" style={{ color: 'var(--brand)' }} /><p className="whitespace-pre-line">{x.body}</p></div>)}</div></Section>}
      <Section title={t('Timane mine', 'Timene mine', 'My hours')}><div className="card rows">
        <button className="row" onClick={() => go('timar')}><span className="flex-1">{t('Denne veka', 'Denne uken', 'This week')}</span><b className="num">{tot ? hm(tot.week, hr) : '…'}</b></button>
        <button className="row" onClick={() => go('timar')}><span className="flex-1">{t('Denne månaden', 'Denne måneden', 'This month')}</span><b className="num">{tot ? hm(tot.month, hr) : '…'}</b></button>
        {!!tot?.rejected && <button className="row" onClick={() => go('timar')}><span className="flex-1">{t('Må rettast', 'Må rettes', 'Needs correcting')}</span><span className="pill bad">{tot.rejected}</span></button>}
        {!!tot?.waiting && <button className="row" onClick={() => go('timar')}><span className="flex-1">{t('Ventar på godkjenning', 'Venter på godkjenning', 'Awaiting approval')}</span><span className="pill wait">{tot.waiting}</span></button>}
      </div></Section>
      <Section title={t('Neste vakter', 'Neste vakter', 'Next shifts')} right={<button className="flex min-h-11 items-center gap-0.5 font-semibold text-muted" onClick={() => go('vaktplan')}>{t('Vaktplan', 'Vaktplan', 'Schedule')}<ChevronRight size={17} /></button>}>
        {!p ? <Skeleton h={90} /> : p.next.length ? <div className="card rows">{p.next.slice(0, 3).map((s) => <div key={s.id} className="row"><span className="flex-1">{cap(fmtDay(dayOf(s.starts_at), loc, { weekday: 'long', day: 'numeric', month: 'short' }))}</span><b className="num">{clock(s.starts_at)}–{clock(s.ends_at)}</b></div>)}</div> : <Empty>{t('Ingen fleire vakter er sette opp enno.', 'Ingen flere vakter er satt opp ennå.', 'No more shifts scheduled yet.')}</Empty>}
      </Section></div></div></>;
}
