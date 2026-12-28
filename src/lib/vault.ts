/**
 * Lagrar innloggingsøkta kryptert i IndexedDB, ikkje i localStorage.
 * Nøkkelen er laga i nettlesaren og kan ikkje hentast ut (extractable: false), så ein kopi av lagringa er verdlaus åleine.
 * Dette vernar ikkje mot skadeleg kode som køyrer inne i appen; mot det har me CSP og ingen eksterne skript.
 */
const DB = 'krambua', STORE = 'kv';
let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const tx = async <R,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> => { const d = await open(); return new Promise((ok, no) => { const r = f(d.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };

let key: Promise<CryptoKey> | null = null;
const getKey = () => (key ??= (async () => {
  const k = await tx<CryptoKey | undefined>('readonly', (s) => s.get('key'));
  if (k) return k;
  const n = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  // to faner kan starte samstundes: den som skreiv først, vinn
  await tx('readwrite', (s) => s.add(n, 'key')).catch(() => {});
  return (await tx<CryptoKey | undefined>('readonly', (s) => s.get('key'))) ?? n;
})());

const memory = new Map<string, string>();   // reserve om IndexedDB er stengd (privat modus)
export const vault = {
  async getItem(k: string) {
    try {
      const v = await tx<{ iv: Uint8Array<ArrayBuffer>; d: ArrayBuffer } | undefined>('readonly', (s) => s.get('s:' + k));
      return v ? new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, await getKey(), v.d)) : memory.get(k) ?? null;
    } catch { return memory.get(k) ?? null; }
  },
  async setItem(k: string, v: string) {
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await getKey(), new TextEncoder().encode(v));
      await tx('readwrite', (s) => s.put({ iv, d }, 's:' + k)); memory.delete(k);
    } catch { memory.set(k, v); }
  },
  async removeItem(k: string) { memory.delete(k); try { await tx('readwrite', (s) => s.delete('s:' + k)); } catch { /* */ } },
};
