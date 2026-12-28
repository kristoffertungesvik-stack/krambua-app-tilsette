import { createClient } from '@supabase/supabase-js';
import { vault } from './vault';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const configured = !!url && !!key;
export const sb = createClient(url || 'http://localhost', key || 'x', { auth: { storage: vault, flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

/** Kallar ein databasefunksjon og kastar feil i staden for å returnere dei */
export async function rpc<R = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<R> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data as R;
}
export async function rows<R>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<R> {
  const { data, error } = await q;
  if (error) throw error;
  return data as R;
}
