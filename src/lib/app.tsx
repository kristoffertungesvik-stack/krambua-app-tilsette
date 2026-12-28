import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Entry, Member, Org } from './types';
import { rows, sb } from './supabase';

export interface App { session: Session; org: Org; me: Member; members: Member[]; leads: boolean; aal2: boolean; reload: () => Promise<void> }
export const AppCtx = createContext<App>(null!);
export const useApp = () => useContext(AppCtx);

const cache = new Map<string, unknown>();   // berre i minnet; borte når appen blir lukka eller du loggar ut
export const clearCache = () => cache.clear();
/** Alle opne visingar hentar på nytt */
export const refresh = () => dispatchEvent(new Event('krambua-refresh'));

/** Hentar data, viser førre svar medan nytt blir henta, og oppdaterer når appen kjem fram att */
export function useLoad<R>(key: string, fn: () => Promise<R>, everyMs = 0) {
  const [data, set] = useState<R | undefined>(() => cache.get(key) as R | undefined); const [error, setErr] = useState<unknown>(null);
  const f = useRef(fn); f.current = fn; const cur = useRef(key); cur.current = key; const seq = useRef(0);
  const load = useCallback(async () => {
    const k = cur.current, n = ++seq.current;
    try { const r = await f.current(); if (k !== cur.current || n !== seq.current) return; cache.set(k, r); set(r); setErr(null); } catch (e) { if (k === cur.current && n === seq.current) setErr(e); }
  }, []);
  useEffect(() => {
    set(cache.get(key) as R | undefined); setErr(null); load();
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis); addEventListener('online', load); addEventListener('krambua-refresh', load);
    const iv = everyMs ? setInterval(vis, everyMs) : 0;
    return () => { document.removeEventListener('visibilitychange', vis); removeEventListener('online', load); removeEventListener('krambua-refresh', load); if (iv) clearInterval(iv); };
  }, [key, everyMs, load]);
  return { data, error, reload: load };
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
