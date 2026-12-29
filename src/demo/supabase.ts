// Berre for den klikkbare demoen (npm run build:demo). Byter ut databasen med oppdikta data i minnet; alt blir borte når sida blir lasta på nytt.
// Den ekte appen brukar aldri denne fila. Reglane her er ei forenkling; dei ekte ligg i supabase/migrations.
import type { Session } from '@supabase/supabase-js';
import { addDays, at, dayOf } from '../lib/time';
type Row = Record<string, any>;
const H = 36e5, M = 6e4, now = Date.now(), iso = (x: number | Date) => new Date(x).toISOString(), uid = () => crypto.randomUUID(), today = dayOf(now), ORG = 'org';
const fail = (m: string): never => { throw new Error(m); };

const people: [string, string, string][] = [['m1', 'Kari Testeigar', 'owner'], ['m2', 'Berit Testleiar', 'manager'], ['m3', 'Jonas Prøvemann', 'staff'], ['m4', 'Ida Eksempel', 'staff'], ['m5', 'Ola Dømesen', 'staff']];
const db: Record<string, Row[]> = {
  organizations: [{ id: ORG, name: 'Testbutikken', timezone: 'Europe/Oslo', breaks_paid: true, use_breaks: false, late_after_min: 5, early_in_min: 15, evening_from: '18:00:00', gps_enabled: false, gps_assessment: null, gps_assessed_on: null, gps_max_accuracy_m: 100 }],
  profiles: [{ id: 'u1', locale: 'nn' }], memberships: people.map(([id, display_name, role]) => ({ id, organization_id: ORG, user_id: id === 'm5' ? null : 'u' + id[1], display_name, role, status: 'active' })),
  invitations: [], locations: [{ id: 'l1', organization_id: ORG, name: 'Testbutikken', address: null, lat: null, lng: null, radius_m: 100, active: true, created_at: iso(now) }], announcements: [{ id: 'a1', organization_id: ORG, body: 'Dette er ein testbeskjed: ny kaffileverandør frå måndag.', active: true, created_at: iso(now) }],
  shifts: [], time_entries: [], breaks: [], clock_events: [], timesheet_approvals: [], task_completions: [], legacy_records: [], audit_logs: [], chat_rooms: [], chat_messages: [], shift_swaps: [],
  products: ['Cola 0,5 l', 'Cola Zero 0,5 l', 'Solo 0,5 l', 'Pepsi Max 0,5 l', 'Pepsi Max 1,5 l', 'Kaffi filtermalt 250 g', 'Kaffikoppar 25 cl', 'Lettmjølk 1 l', 'Heilmjølk 1 l', 'Kvikk Lunsj', 'Melkesjokolade 100 g', 'Pølsebrød 10 pk', 'Grillpølse 1 kg', 'Pommes frites 2 kg', 'Spylarvæske 4 l'].map((name, i) => ({ organization_id: 'org', ean: String(7030000000000 + i * 137), name })),
  order_items: [['Pølsebrød 10 pk', 'm3', 50, null], ['Kaffikoppar 25 cl', 'm4', 140, null], ['Spylarvæske 4 l', 'm3', 1500, 900]].map(([name, by, a, b]) => ({ id: uid(), organization_id: 'org', name, ean: null, added_by: by, added_by_name: by === 'm3' ? 'Jonas Prøvemann' : 'Ida Eksempel', added_at: iso(now - (a as number) * M), ordered_by_name: b ? 'Kari Testeigar' : null, ordered_at: b ? iso(now - (b as number) * M) : null })),
  tasks: ([['Sjekk datoar på mjølk og pålegg', 'Det som går ut i dag, skal frå hylla.', true, 'day'], ['Fyll på brus og is'], ['Vask kaffimaskina', null, false, 'day'], ['Steik bakevarer', null, false, 'day'], ['Vask golv i butikken', null, false, 'evening'], ['Tøm søppel ute', null, false, 'evening'], ['Rydd bord og stolar', null, false, 'evening'], ['Lås bakdøra', null, true, 'evening']] as [string, string?, boolean?, string?][]).map(([title, detail, important, part], i) => ({ id: 't' + i, organization_id: ORG, title, detail: detail ?? null, weekday: 0, part: part ?? null, important: !!important, cleaning: false, sort: i, active: true })),
};
const shift = (member_id: string | null, a: number, b: number, note: string | null = null) => { const r = { id: uid(), organization_id: ORG, member_id, starts_at: iso(a), ends_at: iso(b), note, published: true }; db.shifts.push(r); return r; };
const entry = (x: Row): Row => { const r: Row = { id: uid(), organization_id: ORG, location_id: 'l1', shift_id: null, ended_at: null, manual_break_min: 0, status: 'open', source: 'clock', geo_in: 'off', geo_out: null, note: null, edited: false, decision_comment: null, decided_by: null, decided_at: null, self_approved: false, ...x }; db.time_entries.push(r); return r; };
const slot = Math.floor(now / (15 * M)) * 15 * M;
// i dag, i høve til klokka no, så demoen alltid har noko som skjer
shift('m1', slot, slot + 6 * H); const s3 = shift('m3', slot - 3 * H, slot + 3 * H), s4 = shift('m4', slot - 2 * H, slot + 4 * H); shift('m5', slot - 1 * H, slot + 5 * H);
entry({ member_id: 'm3', shift_id: s3.id, started_at: iso(Date.parse(s3.starts_at) - 4 * M) }); entry({ member_id: 'm4', shift_id: s4.id, started_at: iso(Date.parse(s4.starts_at) + 12 * M) });
db.task_completions.push({ id: uid(), organization_id: ORG, task_id: 't2', title: 'Vask kaffimaskina', day: today, member_id: 'm3', done_by_name: 'Jonas Prøvemann', completed_at: iso(now - 50 * M) });
for (let i = 1; i < 14; i++) { const d = addDays(today, i); shift(i % 2 ? 'm4' : 'm3', +at(d, '08:00'), +at(d, '15:00')); shift(['m1', 'm5', null][i % 3], +at(d, '15:00'), +at(d, '21:30')); }
for (let i = 1; i < 26; i++) { const d = addDays(today, -i), who = ['m3', 'm4', 'm5', 'm1'][i % 4], a = +at(d, '08:00') + ((i * 7) % 11) * M; shift(who, +at(d, '08:00'), +at(d, '15:00')); entry({ member_id: who, started_at: iso(a), ended_at: iso(a + 7 * H + ((i * 13) % 23) * M), status: i > 6 ? 'approved' : 'submitted' }); }
// chat og vaktbyte
const room = (kind: string, other: string | null = null) => { let r = db.chat_rooms.find((x) => x.kind === kind && (!other || x.other === other)); if (!r) db.chat_rooms.push((r = { id: uid(), kind, other, read: 0 })); return r; }; const post = (r: Row, member_id: string, body: string, at = Date.now(), id = uid(), important = false) => { db.chat_messages.push({ id, room_id: r.id, member_id, body, important, created_at: iso(at), deleted_at: null }); };
const grp = room('group'); post(grp, 'm3', 'Hei! Kaffimaskina er rensa.', now - 26 * H); post(grp, 'm4', 'Supert, takk!', now - 25.9 * H); post(grp, 'm3', 'Me er snart tomme for pølsebrød. Har lagt det på bestillingslista.', now - 48 * M); const d4 = room('direct', 'm4'); post(d4, 'm4', 'Kan du ta vakta mi fredag?', now - 30 * M);
const nextOf = (m: string, skip = 0) => db.shifts.filter((s) => s.member_id === m && Date.parse(s.starts_at) > now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[skip];
const swap = (x: Row) => { const r: Row = { id: uid(), organization_id: ORG, status: 'offered', to_all: false, from_member: null, to_member: null, comment: null, updated_at: iso(Date.now()), return_shift_id: null, ...x }; db.shift_swaps.push(r); return r; };
swap({ status: 'asked', from_member: 'm4', to_member: 'm1', shift_id: nextOf('m4', 1).id, return_shift_id: nextOf('m1', 1).id }); swap({ status: 'waiting', from_member: 'm3', to_member: 'm5', shift_id: nextOf('m3', 2).id });

const ME = () => db.memberships.find((m) => m.user_id === 'u1')!; let logId = 0;
const log = (table_name: string, action: string, row_id: string, old_values: Row | null, new_values: Row | null, reason: string | null = null) => { db.audit_logs.push({ id: ++logId, organization_id: ORG, at: iso(Date.now()), actor_name: ME().display_name, table_name, action, row_id, old_values, new_values, reason }); };
const patch = (table: string, r: Row, v: Row, reason: string | null = null) => { const ch = Object.keys(v).filter((k) => r[k] !== v[k]); if (ch.length) log(table, 'update', r.id, Object.fromEntries(ch.map((k) => [k, r[k]])), Object.fromEntries(ch.map((k) => [k, v[k]])), reason); Object.assign(r, v); };

class Query implements PromiseLike<any> {
  private f: ((r: Row) => boolean)[] = []; private sorts: [string, boolean][] = []; private lo = 0; private hi = Infinity; private one = 0; private head = false; private op = 'select'; private val: any;
  constructor(private t: string) {}
  private w(k: string, p: (v: any) => boolean) { this.f.push((r) => p(r[k])); return this; }
  select(_c?: string, o?: { head?: boolean }) { this.head = !!o?.head; return this; } insert(v: any) { this.op = 'insert'; this.val = v; return this; } update(v: any) { this.op = 'update'; this.val = v; return this; } delete() { this.op = 'delete'; return this; }
  eq(k: string, v: any) { return this.w(k, (x) => x === v); } is(k: string, v: any) { return this.w(k, (x) => (x ?? null) === v); } in(k: string, v: any[]) { return this.w(k, (x) => v.includes(x)); }
  gt(k: string, v: any) { return this.w(k, (x) => x > v); } gte(k: string, v: any) { return this.w(k, (x) => x >= v); } lt(k: string, v: any) { return this.w(k, (x) => x < v); }
  order(k: string, o?: { ascending?: boolean }) { this.sorts.push([k, o?.ascending !== false]); return this; } limit(n: number) { this.hi = n; return this; } range(a: number, b: number) { this.lo = a; this.hi = b + 1; return this; } single() { this.one = 1; return this; } maybeSingle() { this.one = 1; return this; }
  private run() {
    const tb = (db[this.t] ??= []); let r = tb.filter((x) => this.f.every((g) => g(x)));
    if (this.op === 'insert') { const n = { id: uid(), active: true, published: true, created_at: iso(Date.now()), ...this.val }; tb.push(n); log(this.t, 'insert', n.id, null, n); return { data: [n], error: null }; }
    if (this.op === 'update') r.forEach((x) => patch(this.t, x, this.val)); if (this.op === 'delete') { r.forEach((x) => log(this.t, 'delete', x.id, x, null)); db[this.t] = tb.filter((x) => !r.includes(x)); }
    if (this.head) return { data: null, count: r.length, error: null };
    for (const [k, up] of [...this.sorts].reverse()) r = [...r].sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (up ? 1 : -1));
    r = structuredClone(r.slice(this.lo, this.hi)); if (this.t === 'time_entries') r.forEach((e) => { e.breaks = db.breaks.filter((b) => b.time_entry_id === e.id).map((b) => ({ ...b })); });
    return { data: this.one ? r[0] ?? null : r, error: null };
  }
  then<A, B>(ok?: ((v: any) => A | PromiseLike<A>) | null, no?: ((e: any) => B | PromiseLike<B>) | null) { return Promise.resolve().then(() => this.run()).then(ok, no); }
}

const mine = () => db.time_entries.find((e) => e.member_id === ME().id && !e.ended_at); const onBreak = (e?: Row) => db.breaks.find((b) => b.time_entry_id === e?.id && !b.ended_at); const member = (id: string) => db.memberships.find((m) => m.id === id)!;
const fns: Record<string, (a: Row) => any> = {
  accept_invitation: () => 'ok',
  clock_in: () => { if (mine()) fail('ALREADY_IN'); const t = Date.now(), e = entry({ member_id: ME().id, started_at: iso(t) }); e.shift_id = db.shifts.find((s) => s.member_id === ME().id && Date.parse(s.starts_at) < t + 4 * H && Date.parse(s.ends_at) > t)?.id ?? null; log('time_entries', 'insert', e.id, null, { ...e }); return e; },
  start_break: () => { const e = mine() ?? fail('NOT_IN'); if (onBreak(e)) fail('ON_BREAK'); db.breaks.push({ id: uid(), organization_id: ORG, time_entry_id: e.id, started_at: iso(Date.now()), ended_at: null }); },
  end_break: () => { (onBreak(mine()) ?? fail('NO_BREAK')).ended_at = iso(Date.now()); },
  clock_out: () => { const e = mine() ?? fail('NOT_IN'), b = onBreak(e), t = iso(Date.now()); if (b) b.ended_at = t; patch('time_entries', e, { ended_at: t, status: 'submitted' }); return e; },
  save_entry: (a) => {
    if (Date.parse(a.p_end) > Date.now() + M) fail('FUTURE'); if (a.p_break_min * M >= Date.parse(a.p_end) - Date.parse(a.p_start)) fail('BAD_BREAK'); const old = db.time_entries.find((e) => e.id === a.p_id), who = old?.member_id ?? a.p_member; if (old?.status === 'locked') fail('LOCKED');
    if (db.time_entries.some((e) => e !== old && e.member_id === who && e.status !== 'rejected' && e.started_at < a.p_end && (e.ended_at ?? '9') > a.p_start)) fail('OVERLAP');
    const v = { started_at: a.p_start, ended_at: a.p_end, manual_break_min: a.p_break_min, status: 'submitted', edited: true, note: a.p_reason, decision_comment: null, decided_by: null, decided_at: null, self_approved: false };
    if (old) { db.breaks.filter((b) => b.time_entry_id === old.id && !b.ended_at).forEach((b) => { b.ended_at = a.p_end; }); patch('time_entries', old, v, a.p_reason); return old; } const e = entry({ member_id: who, source: 'manual', ...v }); log('time_entries', 'insert', e.id, null, { ...e }, a.p_reason); return e;
  },
  decide_entries: (a) => { const st: Row = { approve: 'approved', reject: 'rejected', reopen: 'submitted', lock: 'locked' }; const es = db.time_entries.filter((e) => a.p_ids.includes(e.id) && e.status !== 'open'); es.forEach((e) => patch('time_entries', e, { status: st[a.p_action], decision_comment: a.p_comment, self_approved: a.p_action === 'approve' ? e.member_id === ME().id : a.p_action === 'lock' && e.self_approved }, a.p_comment)); return es.length; },
  chat_overview: () => db.chat_rooms.map((r) => { const l = db.chat_messages.filter((m) => m.room_id === r.id), z = l.reduce<Row | null>((p, m) => (!p || m.created_at > p.created_at ? m : p), null); return { room_id: r.id, kind: r.kind, other_id: r.other, last_body: z?.body ?? null, last_at: z?.created_at ?? null, last_by: z?.member_id ?? null, last_deleted: !!z?.deleted_at, unread: l.filter((m) => m.member_id !== ME().id && Date.parse(m.created_at) > r.read).length }; }),
  send_message: (a) => { const r = a.p_to ? room('direct', a.p_to) : grp; post(r, ME().id, a.p_body, Date.now(), a.p_id, a.p_important); r.read = Date.now(); if (a.p_important) db.announcements.unshift({ id: uid(), organization_id: ORG, body: a.p_body, active: true, created_at: iso(Date.now()) }); setTimeout(() => post(r, a.p_to ?? 'm3', a.p_to ? 'Den er grei! (automatisk svar i demoen)' : 'Fekk det med meg! (automatisk svar i demoen)'), 2500); return r.id; },
  mark_read: (a) => { const r = db.chat_rooms.find((x) => x.id === a.p_room); if (r) r.read = Date.now(); }, delete_message: (a) => { const m = db.chat_messages.find((x) => x.id === a.p_id)!; Object.assign(m, { body: '', deleted_at: iso(Date.now()), important: false }); },
  swap_overview: () => db.shift_swaps.filter((w) => w.status !== 'cancelled').map((w) => { const s = db.shifts.find((x) => x.id === w.shift_id)!, r = db.shifts.find((x) => x.id === w.return_shift_id); return { ...w, s_from: s.starts_at, s_to: s.ends_at, r_from: r?.starts_at ?? null, r_to: r?.ends_at ?? null }; }).sort((a, b) => a.s_from.localeCompare(b.s_from)),
  offer_shift: (a) => { if (db.shift_swaps.some((w) => w.shift_id === a.p_shift && ['offered', 'asked', 'waiting'].includes(w.status))) fail('SWAP_BUSY'); const w = swap({ shift_id: a.p_shift, from_member: ME().id, to_member: a.p_to ?? null, return_shift_id: a.p_return ?? null, to_all: !a.p_to, status: a.p_to ? 'asked' : 'offered' }); if (a.p_to) setTimeout(() => { if (w.status === 'asked') w.status = 'waiting'; }, 6000); return w.id; },
  take_shift: (a) => swap({ shift_id: a.p_shift, to_member: ME().id, to_all: true, status: 'waiting' }).id, answer_swap: (a) => { const w = db.shift_swaps.find((x) => x.id === a.p_id)!; Object.assign(w, a.p_yes ? { status: 'waiting', to_member: ME().id } : { status: 'declined' }); }, cancel_swap: (a) => { db.shift_swaps.find((x) => x.id === a.p_id)!.status = 'cancelled'; },
  decide_swap: (a) => { const w = db.shift_swaps.find((x) => x.id === a.p_id)!; w.status = a.p_yes ? 'approved' : 'rejected'; w.comment = a.p_comment; if (a.p_yes) { db.shifts.find((s) => s.id === w.shift_id)!.member_id = w.to_member; if (w.return_shift_id) db.shifts.find((s) => s.id === w.return_shift_id)!.member_id = w.from_member; } },
  search_products: (a) => { const w = a.p_q.toLowerCase().trim().split(/\s+/); return db.products.filter((p) => w.every((x: string) => p.name.toLowerCase().includes(x))).slice(0, 12); }, find_product: (a) => db.products.find((p) => p.ean === a.p_ean)?.name ?? null,
  add_order: (a) => { if (a.p_ean && !db.products.some((p) => p.ean === a.p_ean)) db.products.push({ organization_id: ORG, ean: a.p_ean, name: a.p_name }); db.order_items.push({ id: a.p_id, organization_id: ORG, name: a.p_name, ean: a.p_ean ?? null, added_by: ME().id, added_by_name: ME().display_name, added_at: iso(Date.now()), ordered_by_name: null, ordered_at: null }); return 'ok'; },
  set_ordered: (a) => db.order_items.filter((o) => a.p_ids.includes(o.id)).forEach((o) => { o.ordered_at = a.p_yes ? iso(Date.now()) : null; o.ordered_by_name = a.p_yes ? ME().display_name : null; }), remove_order: (a) => { db.order_items = db.order_items.filter((o) => o.id !== a.p_id); },
  complete_task: (a) => { const t = db.tasks.find((x) => x.id === a.p_task)!; db.task_completions.push({ id: uid(), organization_id: ORG, task_id: t.id, title: t.title, day: dayOf(Date.now()), member_id: ME().id, done_by_name: ME().display_name, completed_at: iso(Date.now()) }); },
  undo_task: (a) => { db.task_completions = db.task_completions.filter((x) => x.task_id !== a.p_task); },
  save_member: (a) => { if (a.p_id) { const m = member(a.p_id); patch('memberships', m, { display_name: a.p_name.trim(), role: a.p_role, status: a.p_status }); return { ...m }; } const m = { id: uid(), organization_id: ORG, user_id: null, display_name: a.p_name.trim(), role: a.p_role, status: a.p_status }; db.memberships.push(m); log('memberships', 'insert', m.id, null, m); return { ...m }; },
  invite_member: (a) => { db.invitations = db.invitations.filter((i) => i.member_id !== a.p_member); db.invitations.push({ id: uid(), organization_id: ORG, member_id: a.p_member, email: a.p_email.trim().toLowerCase(), expires_at: iso(Date.now() + 14 * 24 * H), accepted_at: null, revoked_at: null }); return 'DEMXKRAMBA'; },
  remove_login: (a) => { patch('memberships', member(a.p_member), { user_id: null }); db.invitations = db.invitations.filter((i) => i.member_id !== a.p_member); },
  anonymize_member: (a) => { patch('memberships', member(a.p_id), { display_name: 'Tidlegare tilsett', user_id: null }); },
  entry_history: (a) => db.audit_logs.filter((l) => l.row_id === a.p_entry).map((l) => ({ id: l.id, at: l.at, who: l.actor_name, what: l.action, old: l.old_values, new: l.new_values, reason: l.reason })),
  export_my_data: () => ({ demo: true, tilsett: ME(), timar: db.time_entries.filter((e) => e.member_id === ME().id) }), import_legacy: () => fail('BAD_FILE'),
};

const session = { user: { id: 'u1', email: 'kari@test.invalid', app_metadata: { provider: 'email' }, identities: [{ provider: 'email' }] } } as unknown as Session; let cur: Session | null = session; const subs = new Set<(e: string, s: Session | null) => void>(); const emit = (e: string) => subs.forEach((f) => f(e, cur)); const ok = async () => ({ data: {} as any, error: null as any });
export const configured = true;
export const sb: any = { from: (t: string) => new Query(t), rpc: async (f: string, a: Row) => { try { return { data: structuredClone(fns[f](a) ?? null), error: null }; } catch (error) { return { data: null, error }; } }, auth: {
  getSession: async () => ({ data: { session: cur } }), onAuthStateChange: (f: (e: string, s: Session | null) => void) => { subs.add(f); return { data: { subscription: { unsubscribe: () => subs.delete(f) } } }; },
  signOut: async (o?: { scope?: string }) => { if (o?.scope !== 'others') { cur = null; emit('SIGNED_OUT'); } return { error: null }; }, signInWithPassword: async () => { cur = session; emit('SIGNED_IN'); return { error: null }; }, signUp: async () => { cur = session; emit('SIGNED_IN'); return { data: { session }, error: null }; }, signInWithOAuth: ok, updateUser: ok,
  mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }), listFactors: async () => ({ data: { totp: [{ id: 'f' }], all: [] }, error: null }), enroll: ok, unenroll: ok, challengeAndVerify: ok },
} };
export async function rpc<R = unknown>(fn: string, args: Row = {}): Promise<R> { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data as R; }
export async function rows<R>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<R> { const { data, error } = await q; if (error) throw error; return data as R; }
