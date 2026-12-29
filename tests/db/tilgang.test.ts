// Tryggleikstestar mot ekte PostgreSQL. Køyr: PGHOST=… PGUSER=postgres npm run test:db
// Lagar ein eigen testdatabase og slettar han etterpå. Alle namn og adresser er oppdikta.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';

const DB = 'krambua_test_' + process.pid;
const admin = new pg.Client({ database: 'postgres' });
let c: pg.Client;
const id: Record<string, string> = {};
let org = '', org2 = '';

type As = { sub: string; aal?: 'aal1' | 'aal2'; more?: object } | null;
/** Køyrer éi spørjing slik ho ville kome frå nettlesaren til denne brukaren */
async function as(who: As, sql: string, params: unknown[] = [], keep = true) {
  await c.query('begin');
  try {
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [who ? JSON.stringify({ sub: who.sub, aal: who.aal ?? 'aal1', role: 'authenticated', ...who.more }) : '']);
    await c.query(`set local role ${who ? 'authenticated' : 'anon'}`);
    const r = await c.query(sql, params);
    await c.query(keep ? 'commit' : 'rollback');
    return r.rows;
  } catch (e) { await c.query('rollback'); throw e; }
}
const one = async (sql: string, p: unknown[] = []) => (await c.query(sql, p)).rows[0];
const U = (n: string, aal: 'aal1' | 'aal2' = 'aal1') => ({ sub: id[n], aal });
const user = async (n: string, google = false, email = n + '@test.invalid') => {
  id[n] = (await one('insert into auth.users (email) values ($1) returning id', [email])).id;
  await c.query('insert into auth.identities (user_id, provider, identity_data) values ($1,$2,$3)', [id[n], google ? 'google' : 'email', { email, email_verified: google }]);
};

beforeAll(async () => {
  await admin.connect();
  await admin.query(`create database ${DB}`);
  c = new pg.Client({ database: DB });
  await c.connect();
  await c.query(readFileSync('supabase/tests/00_shim.sql', 'utf8'));
  for (const f of readdirSync('supabase/migrations').sort()) await c.query(readFileSync('supabase/migrations/' + f, 'utf8'));
  for (const n of ['eigar', 'leiar', 'per', 'kari', 'framand', 'eigar2']) await user(n);
  org = (await one(`select private.setup_owner('eigar@test.invalid','Test Eigar','Testbutikk') id`)).id;
  org2 = (await one(`select private.setup_owner('eigar2@test.invalid','Eigar To','Annan butikk') id`)).id;
  const m = async (n: string, role: string) => { id['m_' + n] = (await one('insert into public.memberships (organization_id,user_id,display_name,role) values ($1,$2,$3,$4) returning id', [org, id[n], n, role])).id; };
  await m('leiar', 'manager'); await m('per', 'staff'); await m('kari', 'staff');
  id.m_eigar = (await one('select id from public.memberships where user_id=$1', [id.eigar])).id;
  id.loc = (await one(`insert into public.locations (organization_id,name,lat,lng,radius_m) values ($1,'Butikken',59.7,5.9,100) returning id`, [org])).id;
  id.task = (await one(`insert into public.tasks (organization_id,title) values ($1,'Kok kaffi') returning id`, [org])).id;
});
afterAll(async () => { await c?.end(); await admin.query(`drop database if exists ${DB}`); await admin.end(); });

const tables = ['organizations', 'profiles', 'memberships', 'invitations', 'locations', 'shifts', 'time_entries', 'breaks', 'clock_events', 'timesheet_approvals', 'tasks', 'task_completions', 'announcements', 'legacy_records', 'audit_logs', 'chat_rooms', 'chat_messages', 'chat_reads', 'shift_swaps', 'products', 'order_items'];

describe('stengt som standard', () => {
  it('alle tabellar i public har RLS', async () => {
    const r = await c.query(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`);
    expect(r.rows).toEqual([]);
    expect((await c.query(`select count(*)::int n from pg_class where relnamespace='public'::regnamespace and relkind='r'`)).rows[0].n).toBe(tables.length);
  });
  it.each(tables)('utan innlogging: ingen tilgang til %s', async (t) => { await expect(as(null, `select * from public.${t}`)).rejects.toThrow(/permission denied/); });
  it('utan innlogging: ingen funksjon kan kallast', async () => {
    const r = await c.query(`select p.proname from pg_proc p where pronamespace in ('public'::regnamespace,'private'::regnamespace) and has_function_privilege('anon', p.oid, 'execute')`);
    expect(r.rows).toEqual([]);
  });
  it('innlogga utan invitasjon ser ingenting', async () => {
    for (const t of tables.filter((x) => x !== 'profiles' && x !== 'invitations')) expect(await as(U('framand', 'aal2'), `select * from public.${t}`)).toEqual([]);
    await expect(as(U('framand', 'aal2'), 'select public.clock_in($1)', [org])).rejects.toThrow('NO_ACCESS');
  });
  it('setup_owner kan ikkje kallast frå appen', async () => { await expect(as(U('per', 'aal2'), `select private.setup_owner('per@test.invalid','x','Testbutikk')`)).rejects.toThrow(/permission denied/); });
});

describe('stempling', () => {
  it('pause er av som standard, og kan slåast på av eigaren', async () => {
    await as(U('per'), 'select public.clock_in($1)', [org], true); await expect(as(U('per'), 'select public.start_break($1)', [org])).rejects.toThrow('BREAKS_OFF');
    await c.query('delete from public.clock_events'); await c.query('delete from public.time_entries');
    await as(U('leiar', 'aal2'), 'update public.organizations set use_breaks=true where id=$1', [org]); expect((await one('select use_breaks b from public.organizations where id=$1', [org])).b).toBe(false);
    await as(U('eigar', 'aal2'), 'update public.organizations set use_breaks=true where id=$1', [org]); expect((await one('select use_breaks b from public.organizations where id=$1', [org])).b).toBe(true);
  });
  it('inn, pause, ut – med tid frå serveren', async () => {
    const e = (await as(U('per'), 'select * from public.clock_in($1)', [org]))[0];
    expect(Math.abs(Date.now() - +e.started_at)).toBeLessThan(5000);
    expect(e.geo_in).toBe('off');
    await expect(as(U('per'), 'select public.clock_in($1)', [org])).rejects.toThrow('ALREADY_IN');
    await as(U('per'), 'select public.start_break($1)', [org]);
    await expect(as(U('per'), 'select public.start_break($1)', [org])).rejects.toThrow('ON_BREAK');
    const o = (await as(U('per'), 'select * from public.clock_out($1)', [org]))[0];
    expect(o.status).toBe('submitted');
    expect((await one('select count(*)::int n from public.breaks where time_entry_id=$1 and ended_at is null', [e.id])).n).toBe(0);
    await expect(as(U('per'), 'select public.clock_out($1)', [org])).rejects.toThrow('NOT_IN');
    id.e_per = e.id;
  });
  it('to samtidige trykk gir berre éi stempling', async () => {
    const mk = async () => { const k = new pg.Client({ database: DB }); await k.connect(); await k.query('begin'); await k.query(`select set_config('request.jwt.claims',$1,true)`, [JSON.stringify({ sub: id.kari, aal: 'aal1' })]); await k.query('set local role authenticated'); return k; };
    const [a, b] = [await mk(), await mk()];
    const run = async (k: pg.Client) => { try { await k.query('select public.clock_in($1)', [org]); await k.query('commit'); return 'ok'; } catch (e) { await k.query('rollback'); return (e as Error).message; } finally { await k.end(); } };
    expect((await Promise.all([run(a), run(b)])).sort()).toEqual(['ALREADY_IN', 'ok']);
  });
  it('oppgåver som står att stoppar ikkje utstempling', async () => { expect((await as(U('kari'), 'select * from public.clock_out($1)', [org]))[0].ended_at).toBeTruthy(); });
});

describe('ein tilsett når ikkje andre sine data', () => {
  it('ser berre eigne timar', async () => {
    const r = await as(U('per'), 'select member_id from public.time_entries');
    expect(r.length).toBe(1); expect(r[0].member_id).toBe(id.m_per);
    expect(await as(U('per'), 'select * from public.clock_events where member_id=$1', [id.m_kari])).toEqual([]);
  });
  it.each([
    [`update public.time_entries set started_at = now() - interval '9 hours'`], [`update public.time_entries set status='approved'`], ['delete from public.time_entries'],
    [`update public.memberships set role='owner'`], ['delete from public.audit_logs'], [`insert into public.timesheet_approvals (organization_id,time_entry_id,action) select organization_id,id,'approve' from public.time_entries`],
    ['select code_hash from public.invitations'], [`insert into public.invitations (organization_id,member_id,email,code_hash) select organization_id,id,'x@y.no','x' from public.memberships`],
  ])('direkte API-kall blir avvist: %s', async (sql) => { await expect(as(U('per', 'aal2'), sql)).rejects.toThrow(/permission denied/); });
  it('kan ikkje lage vakter, endre oppgåver eller innstillingar', async () => {
    await expect(as(U('per', 'aal2'), `insert into public.shifts (organization_id,starts_at,ends_at) values ($1,now(),now()+interval '1 hour')`, [org])).rejects.toThrow(/row-level security/);
    await as(U('per', 'aal2'), `update public.tasks set title='x'`); expect((await one('select title from public.tasks where id=$1', [id.task])).title).toBe('Kok kaffi');
    await as(U('per', 'aal2'), `update public.organizations set name='x'`); expect((await one('select name from public.organizations where id=$1', [org])).name).toBe('Testbutikk');
  });
  it('kan ikkje føre, endre eller godkjenne for andre', async () => {
    const a = [org, null, id.m_kari, new Date(Date.now() - 9e6), new Date(Date.now() - 8e6), 0, 'prøver'];
    await expect(as(U('per', 'aal2'), 'select public.save_entry($1,$2,$3,$4,$5,$6,$7)', a)).rejects.toThrow('NO_ACCESS');
    const k = (await one('select id from public.time_entries where member_id=$1', [id.m_kari])).id;
    await expect(as(U('per', 'aal2'), 'select public.save_entry($1,$2,null,$3,$4,0,$5)', [org, k, a[3], a[4], 'prøver'])).rejects.toThrow('NO_ACCESS');
    await expect(as(U('per', 'aal2'), `select public.decide_entries($1,$2,'approve')`, [org, [id.e_per]])).rejects.toThrow('NO_ACCESS');
  });
  it('eigar i ei anna verksemd ser ingenting her', async () => {
    expect(await as(U('eigar2', 'aal2'), 'select * from public.time_entries')).toEqual([]);
    expect((await as(U('eigar2', 'aal2'), 'select organization_id from public.memberships')).map((r) => r.organization_id)).toEqual([org2]);
    await expect(as(U('eigar2', 'aal2'), `select public.decide_entries($1,$2,'approve')`, [org, [id.e_per]])).rejects.toThrow('NO_ACCESS');
    await as(U('eigar2', 'aal2'), `select public.decide_entries($1,$2,'approve')`, [org2, [id.e_per]]);
    expect((await one('select status from public.time_entries where id=$1', [id.e_per])).status).toBe('submitted');
  });
});

describe('leiar og eigar', () => {
  it('utan tofaktor er dei som vanlege tilsette', async () => {
    expect(await as(U('eigar'), 'select * from public.time_entries')).toEqual([]);
    await expect(as(U('eigar'), `select public.decide_entries($1,$2,'approve')`, [org, [id.e_per]])).rejects.toThrow('NEED_2FA');
  });
  it('godkjenning, avvising med grunn og ny innsending', async () => {
    expect((await as(U('leiar', 'aal2'), `select public.decide_entries($1,$2,'approve') n`, [org, [id.e_per]]))[0].n).toBe(1);
    await expect(as(U('per'), `select public.save_entry($1,$2,null,now()-interval '3 hours',now()-interval '1 hour',0,'gløymde')`, [org, id.e_per])).rejects.toThrow('APPROVED');
    await expect(as(U('leiar', 'aal2'), `select public.decide_entries($1,$2,'reject')`, [org, [id.e_per]])).rejects.toThrow('NEED_REASON');
    await as(U('leiar', 'aal2'), `select public.decide_entries($1,$2,'reject','feil tid')`, [org, [id.e_per]]);
    const r = (await as(U('per'), `select * from public.save_entry($1,$2,null,now()-interval '3 hours',now()-interval '1 hour',10,'gløymde å stemple')`, [org, id.e_per]))[0];
    expect([r.status, r.edited, r.manual_break_min]).toEqual(['submitted', true, 10]);
    const log = await one(`select * from public.audit_logs where table_name='time_entries' and row_id=$1 order by id desc limit 1`, [id.e_per]);
    expect(log.reason).toBe('gløymde å stemple'); expect(log.old_values.started_at).toBeTruthy(); expect(log.actor_name).toBe('per');
  });
  it('historikk: eigen ja, andre sin nei', async () => {
    expect((await as(U('per'), 'select * from public.entry_history($1,$2)', [org, id.e_per])).length).toBeGreaterThan(3);
    await expect(as(U('kari', 'aal2'), 'select * from public.entry_history($1,$2)', [org, id.e_per])).rejects.toThrow('NO_ACCESS');
  });
  it('leiar kan ikkje godkjenne eigne timar, eigar kan (merkt)', async () => {
    const mk = async (n: string) => (await as(U(n, 'aal2'), `select id from public.save_entry($1,null,null,now()-interval '5 hours',now()-interval '4 hours',0,'test')`, [org]))[0].id;
    const l = await mk('leiar'), e = await mk('eigar');
    await expect(as(U('leiar', 'aal2'), `select public.decide_entries($1,$2,'approve')`, [org, [l]])).rejects.toThrow('OWN_HOURS');
    await as(U('eigar', 'aal2'), `select public.decide_entries($1,$2,'approve')`, [org, [e]]);
    expect((await one('select self_approved from public.time_entries where id=$1', [e])).self_approved).toBe(true);
    await as(U('leiar', 'aal2'), `select public.decide_entries($1,$2,'reopen','sjekk')`, [org, [e]]);
    await as(U('leiar', 'aal2'), `select public.decide_entries($1,$2,'approve')`, [org, [e]]);
    expect((await one('select self_approved from public.time_entries where id=$1', [e])).self_approved).toBe(false);
    await expect(as(U('leiar', 'aal2'), `select public.decide_entries($1,$2,'lock')`, [org, [e]])).rejects.toThrow('NO_ACCESS');
    await as(U('eigar', 'aal2'), `select public.decide_entries($1,$2,'lock')`, [org, [e]]);
    await expect(as(U('eigar', 'aal2'), `select public.save_entry($1,$2,null,now()-interval '7 hours',now()-interval '6 hours',0,'test')`, [org, e])).rejects.toThrow('LOCKED');
  });
  it('leiar kan ikkje gi seg sjølv eller andre meir makt', async () => {
    await expect(as(U('leiar', 'aal2'), `select public.save_member($1,$2,'leiar','owner','active')`, [org, id.m_leiar])).rejects.toThrow('NO_ACCESS');
    await expect(as(U('leiar', 'aal2'), `select public.save_member($1,$2,'per','manager','active')`, [org, id.m_per])).rejects.toThrow('NO_ACCESS');
    await expect(as(U('leiar', 'aal2'), `select public.save_member($1,$2,'Test Eigar','owner','disabled')`, [org, id.m_eigar])).rejects.toThrow('NO_ACCESS');
    expect(await as(U('leiar', 'aal2'), 'select * from public.audit_logs')).toEqual([]);
  });
  it('siste eigar kan ikkje fjernast', async () => { await expect(as(U('eigar', 'aal2'), `select public.save_member($1,$2,'Test Eigar','staff','active')`, [org, id.m_eigar])).rejects.toThrow('LAST_OWNER'); });
  it('loggen kan ikkje endrast', async () => { await expect(c.query('delete from public.audit_logs')).rejects.toThrow('APPEND_ONLY'); });
});

describe('føring', () => {
  const save = (a: string, b: string, brk = 0, why = 'test') => as(U('kari'), `select * from public.save_entry($1,null,null,$2::timestamptz,$3::timestamptz,$4,$5)`, [org, a, b, brk, why]);
  it('krev grunngiving og gyldige tider', async () => {
    await expect(save('2026-11-02 09:00+01', '2026-11-02 17:00+01', 0, ' ')).rejects.toThrow('NEED_REASON');
    await expect(save('2026-11-02 17:00+01', '2026-11-02 09:00+01')).rejects.toThrow('BAD_TIME');
    await expect(save('2026-11-02 09:00+01', '2026-11-03 10:00+01')).rejects.toThrow('TOO_LONG');
    await expect(save('2026-11-02 09:00+01', '2026-11-02 10:00+01', 60)).rejects.toThrow('BAD_BREAK');
    await expect(as(U('kari'), `select public.save_entry($1,null,null,now(),now()+interval '2 hours',0,'test')`, [org])).rejects.toThrow('FUTURE');
  });
  it('nattvakt over sommartid, og ingen overlapp', async () => {
    const e = (await save('2026-10-24 22:00 Europe/Oslo', '2026-10-25 06:00 Europe/Oslo'))[0];
    expect((+e.ended_at - +e.started_at) / 36e5).toBe(9);      // klokka blir stilt tilbake den natta
    await expect(save('2026-10-25 05:00 Europe/Oslo', '2026-10-25 09:00 Europe/Oslo')).rejects.toThrow('OVERLAP');
    await save('2026-10-25 06:00 Europe/Oslo', '2026-10-25 09:00 Europe/Oslo');
  });
});

describe('chat', () => {
  const say = async (n: string, to: string | null, body: string, imp = false, aal: 'aal1' | 'aal2' = 'aal1') => { const mid = (await one('select gen_random_uuid() id')).id; const r = (await as(U(n, aal), 'select public.send_message($1,$2,$3,$4,$5) r', [org, mid, to, body, imp]))[0].r; return { mid, room: r }; };
  const see = async (n: string, aal: 'aal1' | 'aal2' = 'aal1') => (await as(U(n, aal), 'select body from public.chat_messages order by created_at')).map((r) => r.body);
  it('gruppa når alle, ei melding mellom to når berre dei to – heller ikkje eigaren ser ho', async () => {
    await say('per', null, 'Hei alle'); const d = await say('per', id.m_kari, 'Berre til Kari');
    expect(await see('per')).toEqual(['Hei alle', 'Berre til Kari']); expect(await see('kari')).toEqual(['Hei alle', 'Berre til Kari']);
    for (const n of ['leiar', 'eigar']) expect(await see(n, 'aal2')).toEqual(['Hei alle']); for (const n of ['eigar2', 'framand']) expect(await see(n, 'aal2')).toEqual([]);
    expect((await say('kari', id.m_per, 'Svar')).room).toBe(d.room);       // same samtale begge vegar
    await expect(as(U('eigar', 'aal2'), 'select public.mark_read($1)', [d.room])).rejects.toThrow('NO_ACCESS'); await expect(as(U('eigar', 'aal2'), 'select public.delete_message($1)', [d.mid])).rejects.toThrow('NO_ACCESS');
  });
  it('ulesne blir talde og nullstilte', async () => {
    const o = async () => (await as(U('kari'), 'select * from public.chat_overview($1)', [org])); let r = await o(); expect(r[0].kind).toBe('group'); expect(r[0].unread).toBe(1); expect(r[1].other_id).toBe(id.m_per); expect(r[1].unread).toBe(0);
    await as(U('kari'), 'select public.mark_read($1)', [r[0].room_id]); expect((await o())[0].unread).toBe(0);
  });
  it('viktig til alle: berre leiar, og ho hamnar på heimskjermen', async () => {
    await expect(say('per', null, 'x', true, 'aal2')).rejects.toThrow('NO_ACCESS'); const m = await say('leiar', null, 'Varelevering kl. 9', true, 'aal2');
    expect((await as(U('per'), 'select body from public.announcements')).map((r) => r.body)).toEqual(['Varelevering kl. 9']); await as(U('leiar', 'aal2'), 'select public.delete_message($1)', [m.mid]); expect(await as(U('per'), 'select body from public.announcements')).toEqual([]);
  });
  it('sletting: eiga melding ja, andre si nei, leiar kan rydde i gruppa – og teksten er borte', async () => {
    const m = await say('per', null, 'Noko dumt'); await expect(as(U('kari', 'aal2'), 'select public.delete_message($1)', [m.mid])).rejects.toThrow('NO_ACCESS'); await as(U('leiar', 'aal2'), 'select public.delete_message($1)', [m.mid]);
    expect((await one('select body from public.chat_messages where id=$1', [m.mid])).body).toBe('');
  });
  it('same melding to gonger blir éi, tomme og for lange blir stoppa, og direkte skriving er stengt', async () => {
    const mid = (await one('select gen_random_uuid() id')).id; for (let i = 0; i < 2; i++) await as(U('per'), 'select public.send_message($1,$2,null,$3)', [org, mid, 'Éin gong']); expect((await one(`select count(*)::int n from public.chat_messages where body='Éin gong'`)).n).toBe(1);
    await expect(say('per', null, '   ')).rejects.toThrow('EMPTY'); await expect(say('per', null, 'x'.repeat(2001))).rejects.toThrow('TOO_LONG_TEXT');
    await expect(as(U('per', 'aal2'), `insert into public.chat_messages (id,organization_id,room_id,member_id,body) select gen_random_uuid(),organization_id,id,$1,'falsk' from public.chat_rooms`, [id.m_kari])).rejects.toThrow(/permission denied/); await expect(as(U('per', 'aal2'), `update public.chat_messages set body='x'`)).rejects.toThrow(/permission denied/);
  });
});

describe('vaktbyte', () => {
  const sh = async (n: string | null, d: number, h = 9, len = 6) => (await one(`insert into public.shifts (organization_id,member_id,starts_at,ends_at) values ($1,$2,date_trunc('day',now())+make_interval(days=>$3,hours=>$4),date_trunc('day',now())+make_interval(days=>$3,hours=>$5)) returning id`, [org, n && id['m_' + n], d, h, h + len])).id as string;
  const who = async (s: string) => (await one('select member_id m from public.shifts where id=$1', [s])).m; const offer = async (n: string, s: string, to: string | null = null, back: string | null = null) => (await as(U(n), 'select public.offer_shift($1,$2,$3,$4) r', [org, s, to && id['m_' + to], back]))[0].r as string;
  const answer = (n: string, w: string, y = true) => as(U(n), 'select public.answer_swap($1,$2,$3)', [org, w, y]); const decide = (n: string, w: string, y = true, aal: 'aal1' | 'aal2' = 'aal2') => as(U(n, aal), 'select public.decide_swap($1,$2,$3,$4)', [org, w, y, y ? null : 'For kort varsel']); const st = async (w: string) => (await one('select status s from public.shift_swaps where id=$1', [w])).s;
  it('byt måndag mot onsdag: ingenting skjer før begge og leiaren har sagt ja', async () => {
    const a = await sh('per', 10), b = await sh('kari', 12), w = await offer('per', a, 'kari', b); await expect(decide('eigar', w)).rejects.toThrow('SWAP_GONE'); await answer('kari', w);
    expect([await who(a), await who(b)]).toEqual([id.m_per, id.m_kari]); await expect(decide('eigar', w, true, 'aal1')).rejects.toThrow('NEED_2FA'); await expect(decide('per', w)).rejects.toThrow('NO_ACCESS');
    await decide('eigar', w); expect([await who(a), await who(b)]).toEqual([id.m_kari, id.m_per]); await expect(decide('eigar', w)).rejects.toThrow('SWAP_GONE');
  });
  it('gjer ledig for alle, ein tek ho, leiar seier nei: vakta blir verande', async () => {
    const a = await sh('per', 14), w = await offer('per', a); expect((await as(U('kari'), 'select id from public.swap_overview($1)', [org])).map((r) => r.id)).toContain(w); await expect(answer('per', w)).rejects.toThrow('NO_ACCESS'); await answer('kari', w); await expect(answer('leiar', w)).rejects.toThrow('SWAP_GONE'); await decide('leiar', w, false); expect(await st(w)).toBe('rejected'); expect(await who(a)).toBe(id.m_per);
  });
  it('ledig vakt kan takast, og den som ombestemmer seg slepp', async () => { const a = await sh(null, 15), w = (await as(U('per'), 'select public.take_shift($1,$2) r', [org, a]))[0].r; await expect(as(U('kari'), 'select public.take_shift($1,$2)', [org, a])).rejects.toThrow('SWAP_BUSY'); await as(U('per'), 'select public.cancel_swap($1,$2)', [org, w]); const w2 = (await as(U('kari'), 'select public.take_shift($1,$2) r', [org, a]))[0].r; await decide('leiar', w2); expect(await who(a)).toBe(id.m_kari); });
  it('stoppar: andre sine vakter, gamle vakter, kollisjon, dobbelt tilbod, og svar frå feil person', async () => {
    const a = await sh('per', 20), k = await sh('kari', 20, 12), old = await sh('per', -2), k2 = await sh('kari', 21);
    await expect(offer('per', k)).rejects.toThrow('BAD_SHIFT'); await expect(offer('per', old)).rejects.toThrow('BAD_SHIFT'); await expect(offer('per', a, 'kari')).rejects.toThrow('SHIFT_CLASH_OTHER'); await expect(offer('per', a, 'kari', a)).rejects.toThrow('BAD_SHIFT');
    const w = await offer('per', a, 'leiar'); await expect(offer('per', a)).rejects.toThrow('SWAP_BUSY'); await expect(answer('kari', w)).rejects.toThrow('NO_ACCESS'); expect((await as(U('kari'), 'select id from public.shift_swaps where id=$1', [w]))).toEqual([]);
    await answer('leiar', w); await expect(decide('leiar', w)).rejects.toThrow('OWN_SWAP'); await as(U('per'), 'select public.cancel_swap($1,$2)', [org, w]); expect(await st(w)).toBe('cancelled');
    const w3 = await offer('per', a, 'leiar', null); await answer('leiar', w3, false); expect(await st(w3)).toBe('declined'); await expect(as(U('per'), `update public.shift_swaps set status='approved'`)).rejects.toThrow(/permission denied/); void k2;
  });
  it('endrar leiaren vakta, fell førespurnaden bort', async () => { const a = await sh('per', 25), w = await offer('per', a, 'kari'); await as(U('leiar', 'aal2'), `update public.shifts set starts_at=starts_at+interval '1 hour' where id=$1`, [a]); expect(await st(w)).toBe('cancelled'); });
});

describe('bestilling', () => {
  const add = async (n: string, name: string, ean: string | null = null) => { const oid = (await one('select gen_random_uuid() id')).id; return { oid, r: (await as(U(n), 'select public.add_order($1,$2,$3,$4) r', [org, oid, name, ean]))[0].r }; };
  it('skann, søk, ny vare – og appen hugsar strekkoden', async () => {
    const list = [{ ean: '0007039317006224', name: 'Gjende Original' }, { ean: '5000112636833', name: 'Cola 0,5 l' }, { ean: '1234', name: 'Cola Zero 0,5 l' }];
    await expect(as(U('per', 'aal2'), 'select public.import_products($1,$2)', [org, JSON.stringify(list)])).rejects.toThrow('NO_ACCESS'); expect((await as(U('eigar', 'aal2'), 'select public.import_products($1,$2) r', [org, JSON.stringify(list)]))[0].r.products).toBe(3);
    const f = async (e: string) => (await as(U('per'), 'select public.find_product($1,$2) r', [org, e]))[0].r; const q = async (t: string) => (await as(U('per'), 'select name from public.search_products($1,$2)', [org, t])).map((r) => r.name);
    expect(await f('7039317006224')).toBe('Gjende Original'); expect(await q('zero cola')).toEqual(['Cola Zero 0,5 l']); expect(await q('%_')).toEqual([]); expect(await f('99887766')).toBeNull();
    expect((await add('per', 'Ny sjokolade', '99887766')).r).toBe('ok'); expect(await f('99887766')).toBe('Ny sjokolade'); expect((await add('kari', 'ny SJOKOLADE')).r).toBe('dup');
  });
  it('merk bestilt og angre, slett berre eigne', async () => {
    const a = await add('per', 'Kaffikoppar'); await as(U('kari'), 'select public.set_ordered($1,$2,true)', [org, [a.oid]]); expect((await one('select ordered_by_name n from public.order_items where id=$1', [a.oid])).n).toBe('kari');
    await as(U('kari'), 'select public.set_ordered($1,$2,false)', [org, [a.oid]]); await expect(as(U('kari'), 'select public.remove_order($1,$2)', [org, a.oid])).rejects.toThrow('NOT_YOURS_ORDER'); await as(U('per'), 'select public.remove_order($1,$2)', [org, a.oid]);
    await expect(as(U('eigar2', 'aal2'), 'select public.add_order($1,gen_random_uuid(),$2)', [org, 'x'])).rejects.toThrow('NO_ACCESS'); expect(await as(U('framand'), 'select * from public.search_products($1,$2)', [org, 'cola']).catch((e) => e.message)).toContain('NO_ACCESS');
  });
  it('bestilte varer forsvinn etter 5 dagar, resten blir ståande', async () => { const a = await add('per', 'Gammal'), b = await add('per', 'Uløyst'); await c.query(`update public.order_items set ordered_at=now()-interval '6 days' where id=$1`, [a.oid]); await c.query(`update public.order_items set added_at=now()-interval '30 days' where id=$1`, [b.oid]); await add('per', 'Utløysar'); const n = (await c.query('select name from public.order_items')).rows.map((r) => r.name); expect(n).not.toContain('Gammal'); expect(n).toContain('Uløyst'); });
});

describe('GPS', () => {
  it('kan ikkje slåast på utan dokumentert vurdering', async () => {
    await expect(as(U('eigar', 'aal2'), 'update public.organizations set gps_enabled=true where id=$1', [org])).rejects.toThrow('gps_krev_vurdering');
    await as(U('eigar', 'aal2'), `update public.organizations set gps_enabled=true, gps_assessed_on='2026-12-01', gps_assessment='Testvurdering: drøfta med dei tilsette, føremål, lagringstid og alternativ.' where id=$1`, [org]);
  });
  it.each([[59.7, 5.9, 10, 'inside'], [59.71, 5.9, 10, 'outside'], [59.7, 5.9, 900, 'uncertain'], [59.7012, 5.9, 60, 'uncertain'], [null, null, null, 'unavailable']])('%s,%s ±%s → %s', async (lat, lng, acc, want) => {
    const r = await as(U('eigar'), 'select * from public.clock_in($1,null,$2,$3,$4)', [org, lat, lng, acc], false);
    expect(r[0].geo_in).toBe(want);
  });
  it('koordinatar blir ikkje lagra nokon stad', async () => {
    const r = await c.query(`select table_name, column_name from information_schema.columns where table_schema='public' and column_name ~ '^(lat|lng|lon|longitude|latitude|accuracy|coords)$' and table_name<>'locations'`);
    expect(r.rows).toEqual([]);
  });
});

describe('invitasjonar', () => {
  const invite = async (n: string, email: string, who = U('eigar', 'aal2')) => {
    const m = (await as(U('eigar', 'aal2'), `select id from public.save_member($1,null,$2,'staff','active')`, [org, n]))[0].id; id['m_' + n] = m;
    return (await as(who, 'select public.invite_member($1,$2,$3) k', [org, m, email]))[0].k as string;
  };
  const accept = async (n: string, code?: string) => (await as(U(n), 'select public.accept_invitation($1) r', [code ?? null]))[0].r;
  it('e-post/passord: rett adresse er ikkje nok, koden må stemme', async () => {
    const code = await invite('ola', 'ola@test.invalid'); await user('ola');
    expect(code).toMatch(/^[A-Z2-9]{10}$/);
    expect(await accept('ola')).toBe('need_code'); expect(await accept('ola', 'FEILKODE22')).toBe('bad_code');
    expect(await accept('ola', code.slice(0, 5).toLowerCase() + '-' + code.slice(5))).toBe('ok');
    expect((await as(U('ola'), 'select name from public.organizations'))[0].name).toBe('Testbutikk');
  });
  it('Google: stadfesta adresse held', async () => { await invite('gro', 'gro@test.invalid'); await user('gro', true); const g = { ...U('gro'), more: { amr: [{ method: 'oauth' }] } };
    expect((await as(g, 'select public.accept_invitation() r'))[0].r).toBe('ok'); });
  it('Google: ein konto nokon andre laga på førehand gir dei ikkje tilgang', async () => {
    await invite('eva', 'eva@test.invalid'); await user('eva');      // den framande lagar konto med passord …
    await c.query(`update auth.users set encrypted_password='x' where id=$1`, [id.eva]);
    const bad = (await one('insert into auth.sessions (user_id) values ($1) returning id', [id.eva])).id, good = (await one('insert into auth.sessions (user_id) values ($1) returning id', [id.eva])).id;
    await c.query(`insert into auth.identities (user_id, provider, identity_data) values ($1,'google',$2)`, [id.eva, { email: 'eva@test.invalid', email_verified: true }]);   // … og Eva loggar inn med Google etterpå
    expect((await as({ ...U('eva'), more: { session_id: bad, amr: [{ method: 'password' }] } }, 'select public.accept_invitation() r'))[0].r).toBe('need_code');
    expect((await as({ ...U('eva'), more: { session_id: good, amr: [{ method: 'oauth' }] } }, 'select public.accept_invitation() r'))[0].r).toBe('ok');
    expect((await one('select encrypted_password p from auth.users where id=$1', [id.eva])).p).toBe('');
    expect((await c.query('select id from auth.sessions where user_id=$1', [id.eva])).rows).toEqual([{ id: good }]);
    expect((await c.query('select provider from auth.identities where user_id=$1', [id.eva])).rows).toEqual([{ provider: 'google' }]);
  });
  it('halvferdig konto som sperrar for adressa kan ryddast bort', async () => {
    await invite('per2', 'per2@test.invalid'); await user('per2'); await as(U('eigar', 'aal2'), 'select public.remove_login($1,$2)', [org, id.m_per2]);
    expect((await one(`select count(*)::int n from auth.users where email='per2@test.invalid'`)).n).toBe(0);
  });
  it('nokon med ei anna adresse kjem ikkje inn, sjølv med koden', async () => { const code = await invite('siv', 'siv@test.invalid'); expect(await accept('framand', code)).toBe('none'); });
  it('koden døyr etter åtte feil', async () => {
    const code = await invite('tor', 'tor@test.invalid'); await user('tor');
    for (let i = 0; i < 8; i++) expect(await accept('tor', 'FEIL')).toBe('bad_code');
    expect(await accept('tor', code)).toBe('none');
  });
  it('ny invitasjon gjer den gamle ugyldig, og tilsette kan ikkje invitere', async () => {
    const a = await invite('liv', 'liv@test.invalid'); await user('liv');
    const b = (await as(U('leiar', 'aal2'), 'select public.invite_member($1,$2,$3) k', [org, id.m_liv, 'liv@test.invalid']))[0].k;
    expect(await accept('liv', a)).toBe('bad_code'); expect(await accept('liv', b)).toBe('ok');
    await expect(as(U('per', 'aal2'), 'select public.invite_member($1,$2,$3)', [org, id.m_siv, 'x@test.invalid'])).rejects.toThrow('NO_ACCESS');
  });
  it('ny innlogging: gammal konto blir sletta, timane står, og berre rett person kan gjere det', async () => {
    await expect(as(U('per', 'aal2'), 'select public.remove_login($1,$2)', [org, id.m_gro])).rejects.toThrow('NO_ACCESS');
    await expect(as(U('leiar', 'aal2'), 'select public.remove_login($1,$2)', [org, id.m_eigar])).rejects.toThrow('NO_ACCESS');
    await as(U('leiar', 'aal2'), 'select public.remove_login($1,$2)', [org, id.m_gro]);
    expect((await one('select count(*)::int n from auth.users where id=$1', [id.gro])).n).toBe(0);
    expect((await one('select user_id, status from public.memberships where id=$1', [id.m_gro]))).toEqual({ user_id: null, status: 'active' });
  });
  it('deaktivert tilsett mistar tilgangen straks, men timane står', async () => {
    await as(U('eigar', 'aal2'), `select public.save_member($1,$2,'kari','staff','disabled')`, [org, id.m_kari]);
    expect(await as(U('kari'), 'select * from public.time_entries')).toEqual([]);
    await expect(as(U('kari'), 'select public.clock_in($1)', [org])).rejects.toThrow('NO_ACCESS');
    expect((await one('select count(*)::int n from public.time_entries where member_id=$1', [id.m_kari])).n).toBe(3);
  });
  it('anonymisering fjernar namnet, også i loggen', async () => {
    await as(U('eigar', 'aal2'), 'select public.anonymize_member($1,$2)', [org, id.m_kari]);
    expect((await one('select display_name from public.memberships where id=$1', [id.m_kari])).display_name).toMatch(/^Tidlegare tilsett/);
    const left = await one(`select count(*)::int n from public.audit_logs where actor_name='kari' or old_values::text like '%kari%' or new_values::text like '%kari%'`);
    expect(left.n).toBe(0); expect((await one(`select count(*)::int n from public.chat_messages where member_id=$1 and body<>''`, [id.m_kari])).n).toBe(0); expect((await one(`select count(*)::int n from public.chat_rooms where kind='direct'`)).n).toBe(0);
    await expect(c.query('delete from public.audit_logs')).rejects.toThrow('APPEND_ONLY');
  });
});

describe('oppgåver', () => {
  it('éi avkryssing per dag; andre kan ikkje angre', async () => {
    const a = (await as(U('per'), 'select * from public.complete_task($1,$2)', [org, id.task]))[0], b = (await as(U('ola'), 'select * from public.complete_task($1,$2)', [org, id.task]))[0];
    expect(b.id).toBe(a.id); expect(a.done_by_name).toBe('per');
    await expect(as(U('ola'), 'select public.undo_task($1,$2)', [org, id.task])).rejects.toThrow('NOT_YOURS');
    await as(U('per'), 'select public.undo_task($1,$2)', [org, id.task]);
    expect((await one('select count(*)::int n from public.task_completions')).n).toBe(0);
  });
  it('import: berre eigar, og ingenting blir dobbelt', async () => {
    const d = { format: 'krambua-1', members: [{ pid: 'p1', name: 'Per Oppdikta' }, { pid: 'p2', name: 'Ny Person' }], tasks: [{ key: 'a', title: 'Vask', weekday: 1, part: 'day', sort: 0 }], completions: [{ key: '2026-10-05/a', task: 'a', title: 'Vask', day: '2026-10-05', pid: 'p1', name: 'Per', at: '2026-10-05T10:00:00Z' }], shifts: [{ key: 's1', pid: 'p2', from: '2026-10-05T10:00:00Z', to: '2026-10-05T14:00:00Z' }], records: [{ kind: 'fil', key: 'x.json', payload: { a: 1 } }] };
    await expect(as(U('leiar', 'aal2'), 'select public.import_legacy($1,$2)', [org, d])).rejects.toThrow('NO_ACCESS');
    const go = async () => (await as(U('eigar', 'aal2'), 'select public.import_legacy($1,$2) r', [org, d]))[0].r;
    expect(await go()).toEqual({ members: 2, tasks: 1, completions: 1, shifts: 1, records: 1 }); expect(await go()).toEqual({ members: 0, tasks: 0, completions: 0, shifts: 0, records: 0 });
    expect((await one('select legacy_person_id p from public.memberships where id=$1', [id.m_per])).p).toBe('p1');
    expect(await as(U('per', 'aal2'), 'select * from public.legacy_records')).toEqual([]);
    await c.query('delete from public.task_completions');
  });
  it('innsyn: eksporten har berre eigne data', async () => {
    const d = (await as(U('per'), 'select public.export_my_data($1) d', [org]))[0].d;
    expect(d.timar.length).toBe(1); expect(d.meldingar.map((x: { tekst: string }) => x.tekst)).toContain('Hei alle'); expect(JSON.stringify(d)).not.toContain(id.m_ola);
  });
  it('for mange stemplingar på kort tid blir bremsa', async () => {
    const go = async () => { for (let i = 0; i < 30; i++) { await as(U('ola'), i % 2 ? 'select public.clock_out($1)' : 'select public.clock_in($1)', [org]); await new Promise((r) => setTimeout(r, 1010)); } };
    await expect(Promise.race([go(), (async () => { await c.query('select 1'); await new Promise((r) => setTimeout(r, 60000)); })()])).rejects.toThrow('RATE_LIMIT');
  }, 70000);
});
