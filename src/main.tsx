import { lazy, StrictMode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Session } from '@supabase/supabase-js';
import { motion, MotionConfig } from 'motion/react';
import { CalendarDays, ClipboardCheck, Clock3, House, LayoutDashboard, ListChecks, MessageCircle, PackagePlus, Settings2, UserRound, UsersRound, type LucideIcon } from 'lucide-react';
import './index.css';
import { AppCtx, clearCache, refresh, useApp, type App as Ctx } from './lib/app';
import { I18n, useI18n, type Lang } from './lib/i18n';
import { configured, rows, rpc, sb } from './lib/supabase';
import type { Member, Org } from './lib/types';
import { Failed, Seg, Skeleton, spring, Toasts } from './ui/ui';
import { Frame, Invite, Login, TwoFactor } from './pages/Auth';
import { Home } from './pages/Home';
import { Todo } from './pages/Tasks';
import { Chat, useChat } from './pages/Chat';
import { Orders, useOrders } from './pages/Orders';
import { useSwaps } from './pages/Swaps';
import { Plan } from './pages/Plan';
import { Hours } from './pages/Hours';
import { Profile } from './pages/Profile';

// kontrollpanelet blir berre henta av dei som skal bruke det
const Overview = lazy(() => import('./admin/Overview').then((m) => ({ default: m.Overview })));
const Timesheets = lazy(() => import('./admin/Timesheets').then((m) => ({ default: m.Timesheets })));
const Staff = lazy(() => import('./admin/Staff').then((m) => ({ default: m.Staff })));
const Settings = lazy(() => import('./admin/Settings').then((m) => ({ default: m.Settings })));

const useRoute = () => { const get = () => location.hash.replace(/^#\/?/, '').split('?')[0].replace('-', '/'); const [r, set] = useState(get); useEffect(() => { const f = () => { set(get()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); return [r, (p: string) => { location.hash = p.replace('/', '-') || 'heim'; }] as const; };

/** Loggar ut når appen har lege ubrukt: 12 timar for leiarar, 14 dagar for tilsette */
function useIdle(leads: boolean, on: boolean) {
  useEffect(() => {
    if (!on) return; const K = 'krambua-sist', max = leads ? 12 * 36e5 : 14 * 864e5; let last = 0;
    const read = () => { try { return +(localStorage.getItem(K) ?? 0); } catch { return 0; } }; const mark = () => { const n = Date.now(); if (n - last < 30_000) return; last = n; try { localStorage.setItem(K, String(n)); } catch { /* */ } };
    const check = () => { const s = read(); if (s && Date.now() - s > max) { try { localStorage.removeItem(K); } catch { /* */ } sb.auth.signOut({ scope: 'local' }); return true; } return false; };
    if (check()) return; mark(); const iv = setInterval(check, 60_000); const vis = () => { if (document.visibilityState === 'visible' && !check()) mark(); }; document.addEventListener('visibilitychange', vis); addEventListener('pointerdown', mark); addEventListener('keydown', mark);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); removeEventListener('pointerdown', mark); removeEventListener('keydown', mark); };
  }, [leads, on]);
}

function Root() {
  const { t, setLang } = useI18n(); const [session, setSession] = useState<Session | null | undefined>(undefined); const [gate, setGate] = useState<'need_code' | 'none' | null>(null); const [ctx, setCtx] = useState<Omit<Ctx, 'reload' | 'session'> | null>(null); const [err, setErr] = useState<unknown>(null); const uid = session?.user.id; const first = useRef(true);
  useEffect(() => { sb.auth.getSession().then(({ data }) => setSession(data.session)); const { data } = sb.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT') { clearCache(); setCtx(null); setGate(null); first.current = true; try { localStorage.removeItem('krambua-sist'); } catch { /* */ } } setSession(s); }); return () => data.subscription.unsubscribe(); }, []);
  const load = useCallback(async () => {
    if (!uid) return; setErr(null);
    try {
      const mine = () => rows<Member[]>(sb.from('memberships').select('id,organization_id,user_id,display_name,role,status').eq('user_id', uid).eq('status', 'active').limit(1)); let me = (await mine())[0];
      if (!me) { const r = await rpc<'ok' | 'need_code' | 'none'>('accept_invitation'); if (r !== 'ok') { setCtx(null); setGate(r === 'need_code' ? 'need_code' : 'none'); return; } me = (await mine())[0]; if (!me) { setGate('none'); return; } }
      const [org, members, lvl, prof] = await Promise.all([rows<Org>(sb.from('organizations').select('*').eq('id', me.organization_id).single()), rows<Member[]>(sb.from('memberships').select('id,organization_id,user_id,display_name,role,status').eq('organization_id', me.organization_id).order('display_name')), sb.auth.mfa.getAuthenticatorAssuranceLevel(), first.current ? sb.from('profiles').select('locale').eq('id', uid).maybeSingle() : null]);
      if (first.current) { first.current = false; let own: string | null = null; try { own = localStorage.getItem('krambua-lang'); } catch { /* */ } const l = prof?.data?.locale as Lang | undefined; if (own && own !== l) sb.from('profiles').update({ locale: own }).eq('id', uid).then(() => {}); else if (l) setLang(l); }
      setGate(null); setCtx({ org, members, me, leads: me.role !== 'staff', aal2: lvl.data?.currentLevel === 'aal2' });
    } catch (e) { setErr(e); }
  }, [uid, setLang]);
  useEffect(() => { load(); const vis = () => { if (document.visibilityState === 'visible') load(); }; document.addEventListener('visibilitychange', vis); return () => document.removeEventListener('visibilitychange', vis); }, [load]);
  useIdle(!!ctx?.leads, !!ctx);
  const value = useMemo(() => (ctx && session ? { ...ctx, session, reload: load } : null), [ctx, session, load]);
  if (!configured) return <Frame><h1 className="title mb-3">KRAMBUA</h1><p className="text-muted">{t('Appen er ikkje kopla til databasen enno. Sjå README.', 'Appen er ikke koblet til databasen ennå. Se README.', 'The app is not connected to its database yet. See the README.')}</p></Frame>;
  if (session === undefined) return null; if (!session) return <Login />;
  if (gate) return <Invite state={gate} email={session.user.email ?? ''} onDone={load} />;
  if (!value) return err ? <Frame><Failed error={err} retry={load} /></Frame> : null;
  return <AppCtx.Provider value={value}><Shell /></AppCtx.Provider>;
}

type Tab = { id: string; label: string; icon: LucideIcon; n?: number; side?: boolean };
function Shell() {
  const { t } = useI18n(); const [route, go] = useRoute(); const { leads, aal2, reload, me } = useApp(); const admin = leads && route.startsWith('admin'); const [a, b = ''] = route.split('/'); const sub = admin ? b : a;
  // haldne varme her, så fanene er klare i det du trykkjer
  const unread = (useChat().data ?? []).reduce((n, r) => n + r.unread, 0), swaps = useSwaps().data ?? []; useOrders();
  const staff: Tab[] = [{ id: '', label: t('Heim', 'Hjem', 'Home'), icon: House }, { id: 'gjeremal', label: t('Gjeremål', 'Gjøremål', 'To do'), icon: ListChecks }, { id: 'vakter', label: t('Vakter', 'Vakter', 'Shifts'), icon: CalendarDays, n: swaps.filter((s) => s.status === 'asked' && s.to_member === me.id).length }, { id: 'bestill', label: t('Bestill', 'Bestill', 'Order'), icon: PackagePlus }, { id: 'chat', label: 'Chat', icon: MessageCircle, n: unread }, { id: 'timar', label: t('Timar', 'Timer', 'Hours'), icon: Clock3, side: true }, { id: 'profil', label: t('Profil', 'Profil', 'Profile'), icon: UserRound, side: true }];
  const boss: Tab[] = [{ id: '', label: t('Oversikt', 'Oversikt', 'Overview'), icon: LayoutDashboard, n: aal2 ? swaps.filter((s) => s.status === 'waiting').length : 0 }, { id: 'timelister', label: t('Timelister', 'Timelister', 'Timesheets'), icon: ClipboardCheck }, { id: 'vakter', label: t('Vaktplan', 'Vaktplan', 'Schedule'), icon: CalendarDays }, { id: 'tilsette', label: t('Tilsette', 'Ansatte', 'Staff'), icon: UsersRound }, { id: 'oppsett', label: t('Oppsett', 'Oppsett', 'Settings'), icon: Settings2 }];
  const tabs = admin ? boss : staff; const cur = tabs.some((x) => x.id === sub) ? sub : ''; const open = (id: string) => go(admin ? (id ? 'admin/' + id : 'admin') : id);
  const mode = leads && <Seg label={t('Visning', 'Visning', 'View')} value={admin ? 'a' : 's'} onChange={(v) => go(v === 'a' ? 'admin' : '')} options={[['s', t('Tilsett', 'Ansatt', 'Staff')], ['a', t('Kontrollpanel', 'Kontrollpanel', 'Control panel')]]} />;
  const page = admin ? (!aal2 ? <TwoFactor onDone={async () => { await reload(); refresh(); }} /> : cur === 'timelister' ? <Timesheets /> : cur === 'vakter' ? <Plan admin key="a" /> : cur === 'tilsette' ? <Staff /> : cur === 'oppsett' ? <Settings /> : <Overview go={open} />)
    : cur === 'gjeremal' ? <Todo /> : cur === 'vakter' ? <Plan key="s" /> : cur === 'bestill' ? <Orders /> : cur === 'chat' ? <Chat to={b} go={go} /> : cur === 'timar' ? <Hours /> : cur === 'profil' ? <Profile go={go} /> : <Home go={go} />;
  const dot = (x: Tab) => !!x.n && <span className="badge" aria-label={`${x.n} ${t('nye', 'nye', 'new')}`}>{x.n > 99 ? '99' : x.n}</span>;
  return <div className="min-[900px]:pl-[264px]">
    <aside className="fixed inset-y-0 left-0 hidden w-[264px] flex-col gap-6 p-4 min-[900px]:flex"><div className="glass flex h-full flex-col rounded-[26px] p-4" style={{ boxShadow: 'var(--shadow)' }}><div className="mb-6 flex items-center gap-3 px-1"><img src={import.meta.env.BASE_URL + 'icon-192.png'} alt="" width={42} height={42} className="rounded-[12px]" /><b className="text-lg tracking-tight">KRAMBUA</b></div>
      {mode && <div className="mb-5">{mode}</div>}<nav className="space-y-1" aria-label={t('Hovudmeny', 'Hovedmeny', 'Main menu')}>{tabs.map((x) => <button key={x.id} aria-current={cur === x.id ? 'page' : undefined} onClick={() => open(x.id)} className="press relative flex min-h-[46px] w-full items-center gap-3 rounded-[14px] px-3 font-semibold" style={cur === x.id ? { color: 'var(--brand)', background: 'var(--fill)' } : undefined}><x.icon size={21} strokeWidth={2} /><span className="flex-1 text-left">{x.label}</span>{dot(x)}</button>)}</nav><p className="small mt-auto truncate px-1 text-muted">{me.display_name}</p></div></aside>
    <main className="page mx-auto max-w-[1180px]">{import.meta.env.MODE === 'demo' && <p className="small mb-3 text-center text-muted">{t('Demo med oppdikta folk. Ingenting blir lagra.', 'Demo med oppdiktede folk. Ingenting blir lagret.', 'Demo with made-up people. Nothing is saved.')}</p>}{mode && <div className="mb-5 min-[900px]:hidden">{mode}</div>}<div key={(admin ? 'a' : 's') + cur} className={cur === 'chat' ? '' : 'page-in'}><Suspense fallback={<Skeleton h={320} />}>{page}</Suspense></div></main>
    <nav className="tabs glass fixed inset-x-3 z-30 mx-auto flex max-w-md rounded-[28px] p-1.5 min-[900px]:hidden" aria-label={t('Hovudmeny', 'Hovedmeny', 'Main menu')}>{tabs.filter((x) => !x.side).map((x) => <button key={x.id} className="tab" aria-current={cur === x.id ? 'page' : undefined} onClick={() => open(x.id)}>{cur === x.id && <motion.i layoutId="tab" className="on" transition={spring} />}<x.icon size={23} strokeWidth={cur === x.id ? 2.3 : 1.9} /><span>{x.label}</span>{!!x.n && <span className="!absolute right-[calc(50%-24px)] top-0.5">{dot(x)}</span>}</button>)}</nav>
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><MotionConfig reducedMotion="user"><I18n><Toasts><Root /></Toasts></I18n></MotionConfig></StrictMode>);
if (import.meta.env.PROD && import.meta.env.MODE !== 'demo' && 'serviceWorker' in navigator) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
