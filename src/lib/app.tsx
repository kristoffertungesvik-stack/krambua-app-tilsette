import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Entry, Member, Org } from './types';
import { rows, sb } from './supabase';

export interface App { session: Session; org: Org; me: Member; members: Member[]; leads: boolean; aal2: boolean; reload: () => Promise<void> }
export const AppCtx = createContext<App>(null!);
export const useApp = () => useContext(AppCtx);

type Slot = { data?: unknown; error: unknown; seq: number; fly: Promise<void> | null; subs: Set<() => void>; fn: () => Promise<unknown> };
const slots = new Map<string, Slot>();   // berre i minnet; borte når appen blir lukka eller du loggar ut
const slot = (k: string) => { let s = slots.get(k); if (!s) slots.set(k, (s = { error: null, seq: 0, fly: null, subs: new Set(), fn: async () => undefined })); return s; };
const tell = (s: Slot) => s.subs.forEach((f) => f());
function fetchSlot(s: Slot, force = false): Promise<void> {
  if (s.fly && !force) return s.fly; const n = ++s.seq;
  const p: Promise<void> = s.fn().then((r) => { if (n === s.seq) { s.data = r; s.error = null; } }, (e) => { if (n === s.seq) s.error = e; }).then(() => { if (n === s.seq) { s.fly = null; tell(s); } });
  return (s.fly = p);
}
export const clearCache = () => { slots.forEach((s) => { s.data = undefined; s.seq++; s.fly = null; }); };
/** Hentar på nytt det som er framme på skjermen. Med namn: berre det som byrjar slik. */
export const refresh = (...names: string[]) => { slots.forEach((s, k) => { if (s.subs.size && (!names.length || names.some((x) => k.startsWith(x)))) fetchSlot(s, true); }); };
/** Endrar det som står på skjermen med ein gong, før serveren har svart. Kall refresh() etterpå, så fasiten kjem inn. */
export const mutate = <R,>(name: string, f: (d: R) => R) => { slots.forEach((s, k) => { if (k.startsWith(name) && s.data !== undefined) { s.data = f(s.data as R); s.seq++; s.fly = null; tell(s); } }); };

/** Hentar data, viser førre svar medan nytt blir henta, og oppdaterer når appen kjem fram att. Same namn = same data, henta éin gong. */
export function useLoad<R>(key: string, fn: () => Promise<R>, everyMs = 0) {
  const s = slot(key); const [, tick] = useState(0); const f = useRef(fn); f.current = fn;
  useEffect(() => {
    const upd = () => tick((n) => n + 1); s.subs.add(upd); s.fn = () => f.current(); fetchSlot(s);
    const vis = () => { if (document.visibilityState === 'visible') fetchSlot(s); };
    document.addEventListener('visibilitychange', vis); addEventListener('online', vis); const iv = everyMs ? setInterval(vis, everyMs) : 0;
    return () => { s.subs.delete(upd); document.removeEventListener('visibilitychange', vis); removeEventListener('online', vis); if (iv) clearInterval(iv); };
  }, [key, everyMs, s]);
  const reload = useCallback(() => fetchSlot(s, true), [s]);
  return { data: s.data as R | undefined, error: s.error, reload };
}
export function useNow(ms = 1000) { const [n, set] = useState(Date.now); useEffect(() => { const i = setInterval(() => set(Date.now()), ms); return () => clearInterval(i); }, [ms]); return n; }

export const ENTRY = 'id,member_id,shift_id,started_at,ended_at,manual_break_min,status,source,geo_in,geo_out,note,edited,decision_comment,decided_at,decided_by,self_approved,breaks(id,started_at,ended_at)';
/** Føringar som rører tidsrommet. Hentar sidevis, så ingenting blir borte om det er mange. */
export async function entries(org: string, from: Date, to: Date, member?: string): Promise<Entry[]> {
  const out: Entry[] = [], size = 500;
  for (let p = 0; ; p++) {
    let q = sb.from('time_entries').select(ENTRY).eq('organization_id', org).gte('started_at', from.toISOString()).lt('started_at', to.toISOString()).order('started_at').order('id').range(p * size, p * size + size - 1);
    if (member) q = q.eq('member_id', member);
    const r = await rows<Entry[]>(q); out.push(...r); if (r.length < size) return out;
  }
}
/** Posisjon blir berre spurt om når du trykkjer, og berre når leiaren har slått på kontrollen */
export function position(): Promise<{ p_lat?: number; p_lng?: number; p_acc?: number }> {
  return new Promise((ok) => { if (!navigator.geolocation) return ok({}); navigator.geolocation.getCurrentPosition((p) => ok({ p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_acc: p.coords.accuracy }), () => ok({}), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }); });
}
