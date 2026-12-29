import { ArrowLeftRight, ChevronRight, Megaphone, TriangleAlert } from 'lucide-react';
import { entries, useApp, useLoad, useNow } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, sb } from '../lib/supabase';
import { addDays, at, cap, clock, dayOf, fmtDay, hm, local, monthRange, sum } from '../lib/time';
import { Failed, Head, Skeleton } from '../ui/ui';
import { Avatar } from './Chat';
import { ClockCard, pick, useMine } from './Clock';
import { useSwaps } from './Swaps';
import { TodoCard } from './Tasks';

export function useTotals() {
  const { org, me } = useApp(); const [a, b] = monthRange(dayOf(Date.now()));
  return useLoad('mine-month:' + me.id + a, async () => { const es = await entries(org.id, at(a, '00:00'), at(b, '00:00'), me.id); return { month: es.filter((e) => e.status !== 'rejected').reduce((n, e) => n + sum(e, org).total, 0), rejected: es.filter((e) => e.status === 'rejected').length }; }, 60_000);
}

/** Heim: stemple, gjere, vite. Resten ligg eitt trykk unna. */
export function Home({ go }: { go: (p: string) => void }) {
  const { t, loc } = useI18n(); const { me } = useApp(); const now = useNow(30_000); const m = useMine(); const tot = useTotals().data; const ask = (useSwaps().data ?? []).filter((s) => s.status === 'asked' && s.to_member === me.id);
  const news = useLoad('news', () => rows<{ id: string; body: string }[]>(sb.from('announcements').select('id,body').eq('active', true).order('created_at', { ascending: false }).limit(3)), 60_000).data;
  const h = +local(now)[1].slice(0, 2), p = m.data && pick(m.data, now), next = p?.next[0]; const nd = next && dayOf(next.starts_at), today = dayOf(now);
  const hello = h < 5 ? t('God natt', 'God natt', 'Good night') : h < 10 ? t('God morgon', 'God morgen', 'Good morning') : h < 18 ? t('Hei', 'Hei', 'Hello') : t('God kveld', 'God kveld', 'Good evening');
  const day = nd && (nd === today ? t('i dag', 'i dag', 'today') : nd === addDays(today, 1) ? t('i morgon', 'i morgen', 'tomorrow') : fmtDay(nd, loc, { weekday: 'long', day: 'numeric', month: 'short' }));
  return <><Head title={`${hello}, ${me.display_name.split(' ')[0]}`} sub={cap(fmtDay(today, loc))} right={<button className="press self-start rounded-full min-[900px]:hidden" aria-label={t('Profil', 'Profil', 'Profile')} onClick={() => go('profil')}><Avatar name={me.display_name} size={46} /></button>} />
    {ask.length > 0 && <button className="press mb-4 flex min-h-[60px] w-full items-center gap-3 rounded-[20px] px-4 text-left font-semibold" style={{ background: 'var(--orange-soft)', color: 'var(--orange-ink)' }} onClick={() => go('vakter')}><ArrowLeftRight size={21} className="shrink-0" /><span className="flex-1">{t('Nokon vil byte vakt med deg', 'Noen vil bytte vakt med deg', 'Someone wants to swap shifts with you')}</span><ChevronRight size={19} /></button>}
    <div className="grid items-start gap-x-6 min-[1100px]:grid-cols-2"><div className="mb-6 min-[1100px]:mb-0">{m.data ? <ClockCard mine={m.data} /> : m.error ? <Failed error={m.error} retry={m.reload} /> : <Skeleton h={250} />}</div><div><TodoCard go={go} />
      {!!news?.length && <div className="card rows mb-6">{news.map((x) => <div key={x.id} className="row !items-start"><Megaphone size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--brand)' }} /><p className="min-w-0 whitespace-pre-line break-words">{x.body}</p></div>)}</div>}
      <div className="card rows"><button className="row" onClick={() => go('vakter')}><span className="flex-1 text-muted">{t('Neste vakt', 'Neste vakt', 'Next shift')}</span><b className="num text-right">{!p ? '…' : next ? `${cap(day!)} ${clock(next.starts_at)}` : t('Ingen enno', 'Ingen ennå', 'None yet')}</b><ChevronRight size={18} className="shrink-0 text-muted" /></button>
        <button className="row" onClick={() => go('timar')}><span className="flex-1 text-muted">{t('Timar denne månaden', 'Timer denne måneden', 'Hours this month')}</span><b className="num">{tot ? hm(tot.month, t('t', 't', 'h')) : '…'}</b><ChevronRight size={18} className="shrink-0 text-muted" /></button>
        {!!tot?.rejected && <button className="row" style={{ color: 'var(--red-ink)' }} onClick={() => go('timar')}><TriangleAlert size={20} /><span className="flex-1 font-semibold">{t('Timar som må rettast', 'Timer som må rettes', 'Hours to correct')}</span><b className="num">{tot.rejected}</b></button>}</div></div></div></>;
}
