import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Info, X } from 'lucide-react';
import { errorText, useI18n } from '../lib/i18n';
import type { EntryStatus, Geo } from '../lib/types';

export const spring = { type: 'spring', bounce: 0, duration: 0.36 } as const;

// ---------- korte meldingar nedst ----------
type Toast = { id: number; text: string; bad?: boolean };
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function Toasts({ children }: { children: ReactNode }) {
  const [list, set] = useState<Toast[]>([]); const n = useRef(0);
  const push = useCallback((text: string, bad?: boolean) => { const id = ++n.current; set([{ id, text, bad }]); setTimeout(() => set((l) => l.filter((x) => x.id !== id)), bad ? 6000 : 3200); }, []);
  return <ToastCtx.Provider value={push}>{children}{createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4" style={{ paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }} role="status" aria-live="polite">
      <AnimatePresence initial={false}>{list.map((x) => (
        <motion.div key={x.id} layout initial={{ opacity: 0, y: -24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16, scale: 0.97 }} transition={spring} style={{ background: 'var(--raised)' }} className="glass pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl px-4 py-3 text-[.9375rem] font-medium">
          {x.bad ? <AlertTriangle size={19} style={{ color: 'var(--red-ink)' }} className="shrink-0" /> : <Check size={19} strokeWidth={2.6} style={{ color: 'var(--green-ink)' }} className="shrink-0" />}{x.text}
        </motion.div>))}</AnimatePresence>
    </div>, document.body)}</ToastCtx.Provider>;
}

/** Køyrer ei handling: sperrar knappen, viser feil på vanleg språk */
export function useAct() {
  const [busy, set] = useState(false); const toast = useToast(); const { t } = useI18n(); const lock = useRef(false);
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    if (lock.current) return false; lock.current = true; set(true);
    try { await f(); if (ok) toast(ok); return true; } catch (e) { console.warn((e as Error)?.message ?? 'feil'); toast(errorText(e, t), true); return false; } finally { lock.current = false; set(false); }
  };
  return [busy, run] as const;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { t } = useI18n(); const box = useRef<HTMLDivElement>(null); const id = useId(); const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open) return; const prev = document.activeElement as HTMLElement | null; box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key === 'Tab' && box.current) { const f = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,a[href]')]; if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
    };
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; addEventListener('keydown', key);
    return () => { document.body.style.overflow = o; removeEventListener('keydown', key); prev?.focus?.(); };
  }, [open]);
  const wide = typeof matchMedia === 'function' && matchMedia('(min-width: 900px)').matches;
  return createPortal(<AnimatePresence>{open && (
    <div className="fixed inset-0 z-40 flex items-end justify-center min-[900px]:items-center">
      <motion.div className="scrim absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
      <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} className="sheet relative w-full max-w-lg outline-none"
        initial={wide ? { opacity: 0, scale: 0.97 } : { y: '100%' }} animate={wide ? { opacity: 1, scale: 1 } : { y: 0 }} exit={wide ? { opacity: 0, scale: 0.97 } : { y: '100%' }} transition={spring}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-bg px-5 pb-2 pt-4"><h2 id={id} className="text-xl font-bold tracking-tight">{title}</h2>
          <button className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill" onClick={onClose} aria-label={t('Lukk', 'Lukk', 'Close')}><X size={20} /></button></div>
        <div className="px-5 pt-1">{children}</div>
      </motion.div>
    </div>)}</AnimatePresence>, document.body);
}

export function Seg<V extends string>({ value, onChange, options, label }: { value: V; onChange: (v: V) => void; options: [V, string][]; label: string }) {
  const id = useId();
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => (
    <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{v === value && <motion.i layoutId={id} className="on" transition={spring} />}<span>{l}</span></button>))}</div>;
}

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block"><span className="mb-1.5 block text-[.9375rem] font-semibold">{label}</span>{children}{hint && <span className="small mt-1.5 block text-muted">{hint}</span>}</label>);

export function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} className="row" onClick={() => onChange(!on)}>
    <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{hint && <span className="small block text-muted">{hint}</span>}</span>
    <span className="relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200" style={{ background: on ? 'var(--green)' : 'var(--fill2)' }}><motion.i className="absolute top-[2px] block h-[27px] w-[27px] rounded-full bg-white shadow" initial={false} animate={{ x: on ? 22 : 2 }} transition={spring} /></span>
  </button>;
}

export const Head = ({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) => (
  <header className="mb-5 flex items-end justify-between gap-3"><div className="min-w-0"><h1 className="title">{title}</h1>{sub && <p className="mt-1.5 text-muted">{sub}</p>}</div>{right}</header>);
export const Section = ({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) => (
  <section className="mb-6"><div className="mb-2 flex min-h-8 items-center justify-between gap-3 px-1"><h2 className="h2">{title}</h2>{right}</div>{children}</section>);
export const Empty = ({ children }: { children: ReactNode }) => <div className="card px-5 py-6 text-center text-muted">{children}</div>;
export const Note = ({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'wait' | 'bad' }) => (
  <div className="flex gap-3 rounded-2xl px-4 py-3 text-[.9375rem]" style={kind === 'info' ? { background: 'var(--fill)' } : kind === 'bad' ? { background: 'var(--red-soft)', color: 'var(--red-ink)' } : { background: 'var(--orange-soft)', color: 'var(--orange-ink)' }}>
    {kind === 'info' ? <Info size={19} className="mt-0.5 shrink-0" /> : <AlertTriangle size={19} className="mt-0.5 shrink-0" />}<div className="min-w-0">{children}</div></div>);
export const Skeleton = ({ h = 120 }: { h?: number }) => <div className="card animate-pulse" style={{ height: h, opacity: 0.6 }} aria-hidden />;

export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  return <div className="card p-5 text-center"><p className="mb-3">{errorText(error, t)}</p><button className="btn sm" onClick={retry}>{t('Prøv att', 'Prøv igjen', 'Try again')}</button></div>;
}

export function StatusPill({ s }: { s: EntryStatus }) {
  const { t } = useI18n();
  const m: Record<EntryStatus, [string, string]> = {
    open: ['ok', t('På jobb no', 'På jobb nå', 'At work now')], submitted: ['wait', t('Til godkjenning', 'Til godkjenning', 'Awaiting approval')], approved: ['ok', t('Godkjent', 'Godkjent', 'Approved')],
    rejected: ['bad', t('Avvist', 'Avvist', 'Rejected')], locked: ['', t('Låst', 'Låst', 'Locked')],
  };
  return <span className={'pill ' + m[s][0]}>{m[s][1]}</span>;
}
export function GeoPill({ g, what }: { g: Geo | null; what: string }) {
  const { t } = useI18n(); if (!g || g === 'off') return null;
  const m = { inside: ['ok', t('innanfor', 'innenfor', 'inside')], outside: ['bad', t('utanfor', 'utenfor', 'outside')], uncertain: ['wait', t('usikker', 'usikker', 'uncertain')], unavailable: ['wait', t('ikkje målt', 'ikke målt', 'not measured')] }[g];
  return <span className={'pill ' + m[0]}>{what}: {m[1]}</span>;
}

export function Form({ onSubmit, children, className = 'space-y-4' }: { onSubmit: () => void; children: ReactNode; className?: string }) {
  return <form className={className} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{children}</form>;
}

/** Spør før noko som ikkje kan angrast */
export function Confirm({ open, onClose, title, text, yes, onYes, danger, busy }: { open: boolean; onClose: () => void; title: string; text: ReactNode; yes: string; onYes: () => void; danger?: boolean; busy?: boolean }) {
  const { t } = useI18n();
  return <Sheet open={open} onClose={onClose} title={title}><div className="mb-5 text-muted">{text}</div><div className="grid grid-cols-2 gap-3"><button className="btn" onClick={onClose}>{t('Avbryt', 'Avbryt', 'Cancel')}</button><button className={'btn ' + (danger ? 'bad' : 'ink')} disabled={busy} onClick={onYes}>{yes}</button></div></Sheet>;
}
