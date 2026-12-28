-- Handlingar. All skriving til timar, stempling, tilsette og invitasjonar går gjennom desse.
-- Feilkodane (t.d. ALREADY_IN) blir omsette til norsk/engelsk i appen.

-- ---------- GPS: koordinatane blir vurderte og kasta. Berre resultatet blir lagra. ----------
create function private.geo_check(p_org uuid, p_location uuid, p_lat double precision, p_lng double precision, p_acc double precision)
returns public.geo_result language plpgsql stable security definer set search_path = '' as $$
declare o public.organizations; l public.locations; d double precision;
begin
  select * into o from public.organizations where id = p_org;
  if not o.gps_enabled then return 'off'; end if;
  select * into l from public.locations where id = p_location and organization_id = p_org;
  if l.id is null or l.lat is null or l.lng is null then return 'off'; end if;
  if p_lat is null or p_lng is null or p_acc is null or p_acc < 0 or abs(p_lat) > 90 or abs(p_lng) > 180 then return 'unavailable'; end if;
  if p_acc > o.gps_max_accuracy_m then return 'uncertain'; end if;
  d := 2 * 6371000 * asin(least(1, sqrt(power(sin(radians(p_lat - l.lat) / 2), 2)
       + cos(radians(l.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - l.lng) / 2), 2))));
  if d <= l.radius_m then return 'inside'; end if;
  if d - p_acc <= l.radius_m then return 'uncertain'; end if;
  return 'outside';
end $$;

create function private.require_member(p_org uuid) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare m uuid := private.my_member(p_org);
begin if m is null then raise exception 'NO_ACCESS' using errcode = '42501'; end if; return m; end $$;

create function private.require_admin(p_org uuid) returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.my_role(p_org) in ('owner','manager'), false) and not private.has_2fa() then raise exception 'NEED_2FA' using errcode = '42501'; end if;
  if not private.is_admin(p_org) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  return private.my_member(p_org);
end $$;

-- éi handling om gongen per tilsett
create function private.lock_member(p_member uuid) returns void language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(p_member::text, 7));
$$;

create function private.check_overlap(p_member uuid, p_start timestamptz, p_end timestamptz, p_skip uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.time_entries where member_id = p_member and id is distinct from p_skip and status <> 'rejected'
             and started_at < coalesce(p_end, 'infinity') and coalesce(ended_at, 'infinity') > p_start) then
    raise exception 'OVERLAP';
  end if;
end $$;

-- ---------- stempling ----------
create function public.clock_in(p_org uuid, p_location uuid default null, p_lat double precision default null, p_lng double precision default null, p_acc double precision default null, p_note text default null)
returns public.time_entries language plpgsql security definer set search_path = '' as $$
declare m uuid := private.require_member(p_org); loc uuid := p_location; g public.geo_result; e public.time_entries; s uuid; t timestamptz := date_trunc('second', now());
begin
  perform private.rate_limit('clock', 20, interval '10 minutes');
  perform private.lock_member(m);
  if exists (select 1 from public.time_entries where member_id = m and ended_at is null) then raise exception 'ALREADY_IN'; end if;
  if loc is null then select id into loc from public.locations where organization_id = p_org and active order by created_at limit 1;
  elsif not exists (select 1 from public.locations where id = loc and organization_id = p_org and active) then raise exception 'BAD_LOCATION'; end if;
  perform private.check_overlap(m, t, null, null);
  g := private.geo_check(p_org, loc, p_lat, p_lng, p_acc);
  -- næraste eiga vakt som startar innan 4 timar, eller som er i gang
  select id into s from public.shifts where organization_id = p_org and member_id = m and published
    and starts_at < t + interval '4 hours' and ends_at > t order by starts_at limit 1;
  insert into public.time_entries (organization_id, member_id, location_id, shift_id, started_at, geo_in, note)
  values (p_org, m, loc, s, t, g, nullif(trim(p_note), '')) returning * into e;
  insert into public.clock_events (organization_id, member_id, time_entry_id, kind, at, geo) values (p_org, m, e.id, 'in', t, g);
  return e;
end $$;

create function public.start_break(p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := private.require_member(p_org); e uuid;
begin
  perform private.rate_limit('clock', 20, interval '10 minutes');
  perform private.lock_member(m);
  select id into e from public.time_entries where member_id = m and ended_at is null;
  if e is null then raise exception 'NOT_IN'; end if;
  if exists (select 1 from public.breaks where time_entry_id = e and ended_at is null) then raise exception 'ON_BREAK'; end if;
  insert into public.breaks (organization_id, time_entry_id, started_at) values (p_org, e, now());
  insert into public.clock_events (organization_id, member_id, time_entry_id, kind) values (p_org, m, e, 'break_start');
end $$;

create function public.end_break(p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := private.require_member(p_org); e uuid; n int;
begin
  perform private.rate_limit('clock', 20, interval '10 minutes');
  perform private.lock_member(m);
  select id into e from public.time_entries where member_id = m and ended_at is null;
  update public.breaks set ended_at = now() where time_entry_id = e and ended_at is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'NO_BREAK'; end if;
  insert into public.clock_events (organization_id, member_id, time_entry_id, kind) values (p_org, m, e, 'break_end');
end $$;

-- Utstempling blir aldri stoppa av GPS eller oppgåver som står att
create function public.clock_out(p_org uuid, p_lat double precision default null, p_lng double precision default null, p_acc double precision default null, p_note text default null)
returns public.time_entries language plpgsql security definer set search_path = '' as $$
declare m uuid := private.require_member(p_org); e public.time_entries; g public.geo_result; t timestamptz := now();
begin
  perform private.rate_limit('clock', 20, interval '10 minutes');
  perform private.lock_member(m);
  select * into e from public.time_entries where member_id = m and ended_at is null;
  if e.id is null then raise exception 'NOT_IN'; end if;
  if t <= e.started_at then t := e.started_at + interval '1 second'; end if;
  g := private.geo_check(p_org, e.location_id, p_lat, p_lng, p_acc);
  update public.breaks set ended_at = greatest(t, started_at) where time_entry_id = e.id and ended_at is null;
  update public.time_entries set ended_at = t, status = 'submitted', geo_out = g, updated_at = now(),
    note = coalesce(nullif(trim(p_note), ''), note) where id = e.id returning * into e;
  insert into public.clock_events (organization_id, member_id, time_entry_id, kind, at, geo) values (p_org, m, e.id, 'out', t, g);
  return e;
end $$;

-- ---------- manuell føring og retting (krev alltid grunngiving) ----------
create function public.save_entry(p_org uuid, p_id uuid, p_member uuid, p_start timestamptz, p_end timestamptz, p_break_min int, p_reason text)
returns public.time_entries language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); adm boolean := private.is_admin(p_org); who uuid; e public.time_entries; s uuid;
begin
  perform private.rate_limit('entry', 60, interval '10 minutes');
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'NEED_REASON'; end if;
  if p_start is null or p_end is null or p_end <= p_start then raise exception 'BAD_TIME'; end if;
  if p_end > now() + interval '1 minute' then raise exception 'FUTURE'; end if;
  if p_end - p_start > interval '24 hours' then raise exception 'TOO_LONG'; end if;
  if coalesce(p_break_min, 0) * interval '1 minute' >= p_end - p_start then raise exception 'BAD_BREAK'; end if;
  perform set_config('app.reason', left(trim(p_reason), 500), true);
  if p_id is null then
    who := coalesce(p_member, me);
    if who <> me then perform private.require_admin(p_org); end if;
    if not exists (select 1 from public.memberships where id = who and organization_id = p_org) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
    perform private.lock_member(who);
    perform private.check_overlap(who, p_start, p_end, null);
    select id into s from public.shifts where organization_id = p_org and member_id = who and starts_at < p_end and ends_at > p_start order by starts_at limit 1;
    insert into public.time_entries (organization_id, member_id, location_id, shift_id, started_at, ended_at, manual_break_min, status, source, note, edited)
    values (p_org, who, (select id from public.locations where organization_id = p_org and active order by created_at limit 1), s, p_start, p_end, coalesce(p_break_min, 0), 'submitted', 'manual', left(trim(p_reason), 500), true)
    returning * into e;
  else
    select * into e from public.time_entries where id = p_id and organization_id = p_org for update;
    if e.id is null or (e.member_id <> me and not adm) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
    if e.status = 'locked' then raise exception 'LOCKED'; end if;
    if e.status = 'approved' and not adm then raise exception 'APPROVED'; end if;
    perform private.lock_member(e.member_id);
    perform private.check_overlap(e.member_id, p_start, p_end, e.id);
    -- pausar utanfor den nye tida blir klipte; talet i p_break_min gjeld i tillegg til stempla pausar
    delete from public.breaks where time_entry_id = e.id and (started_at >= p_end or coalesce(ended_at, p_end) <= p_start);
    update public.breaks set started_at = greatest(started_at, p_start), ended_at = least(coalesce(ended_at, p_end), p_end) where time_entry_id = e.id;
    -- ei endring må alltid godkjennast på nytt
    update public.time_entries set started_at = p_start, ended_at = p_end, manual_break_min = coalesce(p_break_min, 0), status = 'submitted', edited = true,
      note = left(trim(p_reason), 500), decided_by = null, decided_at = null, decision_comment = null, self_approved = false, updated_at = now()
      where id = e.id returning * into e;
  end if;
  return e;
end $$;

-- Endringshistorikk for éi føring. Den tilsette ser sin eigen; leiar ser alle.
create function public.entry_history(p_org uuid, p_entry uuid) returns table (id bigint, at timestamptz, who text, what text, old jsonb, new jsonb, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org);
begin
  if not exists (select 1 from public.time_entries e where e.id = p_entry and e.organization_id = p_org and (e.member_id = me or private.is_admin(p_org))) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  return query select l.id, l.at, l.actor_name, l.action, l.old_values - array['decided_by','organization_id'], l.new_values - array['decided_by','organization_id'], l.reason
    from public.audit_logs l where l.organization_id = p_org and l.table_name = 'time_entries' and l.row_id = p_entry::text order by l.id;
end $$;

-- ---------- godkjenning ----------
create function public.decide_entries(p_org uuid, p_ids uuid[], p_action text, p_comment text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_org); own boolean := private.is_owner(p_org); e public.time_entries; n int := 0; c text := nullif(left(trim(coalesce(p_comment, '')), 500), '');
begin
  if p_action not in ('approve','reject','reopen','lock') then raise exception 'BAD_ACTION'; end if;
  if p_action in ('reject','reopen') and c is null then raise exception 'NEED_REASON'; end if;
  if p_action = 'lock' and not own then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 1000 then raise exception 'TOO_MANY'; end if;
  perform set_config('app.reason', coalesce(c, ''), true);
  for e in select * from public.time_entries where organization_id = p_org and id = any(p_ids) order by id for update loop
    if e.member_id = me and not own then raise exception 'OWN_HOURS'; end if;      -- leiar kan ikkje godkjenne seg sjølv
    if p_action = 'approve' and e.status in ('submitted','rejected') then
      update public.time_entries set status = 'approved', decided_by = me, decided_at = now(), decision_comment = c, self_approved = (e.member_id = me), updated_at = now() where id = e.id;
    elsif p_action = 'reject' and e.status in ('submitted','approved') then
      update public.time_entries set status = 'rejected', decided_by = me, decided_at = now(), decision_comment = c, self_approved = false, updated_at = now() where id = e.id;
    elsif p_action = 'reopen' and (e.status = 'approved' or (e.status = 'locked' and own)) then
      update public.time_entries set status = 'submitted', decided_by = null, decided_at = null, decision_comment = c, self_approved = false, updated_at = now() where id = e.id;
    elsif p_action = 'lock' and e.status = 'approved' then
      update public.time_entries set status = 'locked', updated_at = now() where id = e.id;
    else continue; end if;
    insert into public.timesheet_approvals (organization_id, time_entry_id, action, comment, by_member) values (p_org, e.id, p_action, c, me);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- oppgåver ----------
create function public.complete_task(p_org uuid, p_task uuid, p_comment text default null) returns public.task_completions
language plpgsql security definer set search_path = '' as $$
declare m uuid := private.require_member(p_org); t public.tasks; r public.task_completions; d date;
begin
  perform private.rate_limit('task', 200, interval '10 minutes');
  select (now() at time zone timezone)::date into d from public.organizations where id = p_org;
  select * into t from public.tasks where id = p_task and organization_id = p_org and active;
  if t.id is null then raise exception 'BAD_TASK'; end if;
  insert into public.task_completions (organization_id, task_id, title, day, member_id, done_by_name, time_entry_id, comment)
  values (p_org, t.id, t.title, d, m, (select display_name from public.memberships where id = m),
    (select id from public.time_entries where member_id = m and ended_at is null), nullif(left(trim(p_comment), 1000), ''))
  on conflict (task_id, day) where task_id is not null do nothing returning * into r;
  if r.id is null then select * into r from public.task_completions where task_id = p_task and day = d; end if;
  return r;
end $$;

create function public.undo_task(p_org uuid, p_task uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := private.require_member(p_org); d date; r public.task_completions;
begin
  perform private.rate_limit('task', 200, interval '10 minutes');
  select (now() at time zone timezone)::date into d from public.organizations where id = p_org;
  select * into r from public.task_completions where organization_id = p_org and task_id = p_task and day = d;
  if r.id is null then return; end if;
  if r.member_id is distinct from m and not private.is_admin(p_org) then raise exception 'NOT_YOURS'; end if;
  delete from public.task_completions where id = r.id;
end $$;

-- ---------- tilsette og invitasjonar ----------
create function public.save_member(p_org uuid, p_id uuid, p_name text, p_role public.member_role, p_status public.member_status) returns public.memberships
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_org); own boolean := private.is_owner(p_org); r public.memberships;
begin
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'NEED_NAME'; end if;
  if p_id is null then
    if p_role <> 'staff' and not own then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
    insert into public.memberships (organization_id, display_name, role, status) values (p_org, trim(p_name), p_role, p_status) returning * into r;
  else
    select * into r from public.memberships where id = p_id and organization_id = p_org for update;
    if r.id is null then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
    -- berre eigar kan endre roller, og leiar kan ikkje røre andre leiarar eller eigarar
    if not own and (p_role <> r.role or r.role <> 'staff') then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
    update public.memberships set display_name = trim(p_name), role = p_role, status = p_status where id = p_id returning * into r;
    if p_status = 'disabled' then update public.invitations set revoked_at = now() where member_id = p_id and accepted_at is null and revoked_at is null; end if;
  end if;
  return r;
end $$;

-- Gir ein eingongskode (10 teikn). Berre avtrykket blir lagra.
create function public.invite_member(p_org uuid, p_member uuid, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_org); m public.memberships; raw bytea; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; code text := ''; b int; i int := 0; em text := lower(trim(p_email));
begin
  perform private.rate_limit('invite', 30, interval '1 hour');
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'BAD_EMAIL'; end if;
  select * into m from public.memberships where id = p_member and organization_id = p_org;
  if m.id is null then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if m.user_id is not null then raise exception 'HAS_LOGIN'; end if;
  if m.status <> 'active' then raise exception 'DISABLED'; end if;
  if m.role <> 'staff' and not private.is_owner(p_org) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  while char_length(code) < 10 loop          -- forkastingsmetode, så alle teikn er like sannsynlege
    raw := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
    for i in 0..31 loop b := get_byte(raw, i); if b < 248 and char_length(code) < 10 then code := code || substr(abc, b % 31 + 1, 1); end if; end loop;
  end loop;
  update public.invitations set revoked_at = now() where member_id = p_member and accepted_at is null and revoked_at is null;
  insert into public.invitations (organization_id, member_id, email, code_hash, created_by)
  values (p_org, p_member, em, encode(sha256(convert_to(code, 'UTF8')), 'hex'), auth.uid());
  return code;
end $$;

-- Gløymt passord, mista telefon eller mista tofaktor: slettar innlogginga (ikkje timane), så personen kan inviterast på nytt.
create function public.remove_login(p_org uuid, p_member uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_org); m public.memberships;
begin
  select * into m from public.memberships where id = p_member and organization_id = p_org for update;
  if m.id is null or m.id = me then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if m.role <> 'staff' and not private.is_owner(p_org) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if m.user_id is null then
    -- ikkje kopla enno: rydd bort ein halvferdig konto som sperrar for adressa i invitasjonen
    delete from auth.users a using public.invitations i where i.member_id = m.id and i.accepted_at is null and lower(a.email) = i.email
      and not exists (select 1 from public.memberships x where x.user_id = a.id);
    return;
  end if;
  if exists (select 1 from public.memberships where user_id = m.user_id and organization_id <> p_org) then
    update public.memberships set user_id = null where id = m.id;       -- kontoen er i bruk ein annan stad: berre kople frå
  else
    update public.memberships set user_id = null where id = m.id;
    delete from auth.users where id = m.user_id;
  end if;
end $$;

create function public.revoke_invitation(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  select organization_id into o from public.invitations where id = p_id;
  if o is null then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  perform private.require_admin(o);
  update public.invitations set revoked_at = now() where id = p_id and accepted_at is null and revoked_at is null;
end $$;

-- Knyter den innlogga brukaren til invitasjonen sin.
-- Google har stadfesta e-posten, så då held adressa. Med e-post/passord må koden òg stemme, for der er ikkje adressa stadfesta.
-- Returnerer 'ok', 'need_code', 'bad_code' eller 'none'. (Feil kode må ikkje rulle tilbake teljaren, difor ingen exception.)
create function public.accept_invitation(p_code text default null) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); em text; v public.invitations; google boolean; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if u is null then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if exists (select 1 from public.memberships where user_id = u and status = 'active') then return 'ok'; end if;
  perform private.rate_limit('accept', 15, interval '1 hour');
  select lower(email) into em from auth.users where id = u;
  select i.* into v from public.invitations i join public.memberships m on m.id = i.member_id
    where i.email = em and i.accepted_at is null and i.revoked_at is null and i.expires_at > now() and m.user_id is null and m.status = 'active'
    order by i.created_at desc limit 1 for update of i;
  if v.id is null then return 'none'; end if;
  -- Google-vegen gjeld berre når nettopp denne økta er logga inn med Google, ikkje berre fordi kontoen har Google knytt til seg
  select coalesce(auth.jwt() -> 'amr' @> '[{"method":"oauth"}]', false) and exists (select 1 from auth.identities where user_id = u and provider = 'google' and lower(identity_data ->> 'email') = em
                 and coalesce((identity_data ->> 'email_verified')::boolean, false)) into google;
  if not google then
    if c = '' then return 'need_code'; end if;
    if v.code_hash <> encode(sha256(convert_to(c, 'UTF8')), 'hex') then
      update public.invitations set failed_attempts = failed_attempts + 1, revoked_at = case when failed_attempts + 1 >= 8 then now() end where id = v.id;
      return 'bad_code';
    end if;
  else
    -- Nokon kan ha laga ein konto med adressa på førehand og sett sitt eige passord. Fjern passordet og alle andre økter før tilgang blir gitt.
    delete from auth.identities where user_id = u and provider <> 'google';
    update auth.users set encrypted_password = '' where id = u;
    delete from auth.sessions where user_id = u and id::text is distinct from auth.jwt() ->> 'session_id';
  end if;
  update public.memberships set user_id = u where id = v.member_id;
  update public.invitations set accepted_at = now() where id = v.id;
  return 'ok';
end $$;

-- ---------- personvern ----------
create function public.export_my_data(p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m uuid := private.require_member(p_org);
begin
  perform private.rate_limit('export', 10, interval '1 hour');
  return jsonb_build_object('laga', now(),
    'tilsett', (select to_jsonb(x) from public.memberships x where id = m),
    'konto', (select jsonb_build_object('epost', email, 'oppretta', created_at) from auth.users where id = auth.uid()),
    'timar', (select coalesce(jsonb_agg(to_jsonb(x) order by started_at), '[]') from public.time_entries x where member_id = m),
    'pausar', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.breaks b join public.time_entries x on x.id = b.time_entry_id where x.member_id = m),
    'stemplingar', (select coalesce(jsonb_agg(to_jsonb(x) order by at), '[]') from public.clock_events x where member_id = m),
    'vakter', (select coalesce(jsonb_agg(to_jsonb(x) order by starts_at), '[]') from public.shifts x where member_id = m),
    'oppgaver', (select coalesce(jsonb_agg(to_jsonb(x) order by completed_at), '[]') from public.task_completions x where member_id = m));
end $$;

-- Når lagringstida er ute: fjernar namn og innlogging, men lèt timetala stå. Berre eigar, og berre for deaktiverte.
create function public.anonymize_member(p_org uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.memberships; alias text;
begin
  perform private.require_admin(p_org);
  if not private.is_owner(p_org) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  select * into r from public.memberships where id = p_id and organization_id = p_org;
  if r.id is null or r.status <> 'disabled' then raise exception 'NOT_DISABLED'; end if;
  alias := 'Tidlegare tilsett ' || left(r.id::text, 4);
  alter table public.audit_logs disable trigger append_only;
  update public.memberships set display_name = alias, user_id = null, legacy_person_id = null where id = p_id;
  update public.task_completions set done_by_name = alias, comment = null where member_id = p_id;
  update public.time_entries set note = null, decision_comment = null where member_id = p_id;
  delete from public.invitations where member_id = p_id;
  if r.user_id is not null and not exists (select 1 from public.memberships where user_id = r.user_id) then delete from auth.users where id = r.user_id; end if;
  update public.audit_logs set old_values = null, new_values = null, reason = null
    where organization_id = p_org and ((table_name = 'memberships' and row_id = p_id::text) or (table_name = 'invitations' and (old_values ->> 'member_id' = p_id::text or new_values ->> 'member_id' = p_id::text))
      or (table_name = 'time_entries' and row_id in (select id::text from public.time_entries where member_id = p_id)));
  update public.audit_logs set actor_name = alias where organization_id = p_org and r.user_id is not null and actor_user = r.user_id;
  alter table public.audit_logs enable trigger append_only;
end $$;

-- ---------- oppstart: berre frå SQL-editoren i Supabase, aldri frå appen ----------
create function private.setup_owner(p_email text, p_name text, p_org_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid; o uuid;
begin
  select id into u from auth.users where lower(email) = lower(trim(p_email));
  if u is null then raise exception 'Fann ingen brukar med den e-posten. Logg inn i appen éin gong først.'; end if;
  select id into o from public.organizations where name = p_org_name;
  if o is null then insert into public.organizations (name) values (p_org_name) returning id into o; end if;
  update public.memberships set user_id = u, role = 'owner', status = 'active' where organization_id = o and display_name = p_name;
  if not found then insert into public.memberships (organization_id, user_id, display_name, role) values (o, u, p_name, 'owner'); end if;
  return o;
end $$;

-- ---------- kven får kalle kva ----------
revoke execute on all functions in schema public, private from public, anon;
revoke execute on all functions in schema private from authenticated;
grant execute on function private.my_member(uuid), private.my_role(uuid), private.has_2fa(), private.is_member(uuid), private.is_admin(uuid), private.is_owner(uuid) to authenticated;
grant execute on function
  public.clock_in(uuid, uuid, double precision, double precision, double precision, text), public.start_break(uuid), public.end_break(uuid),
  public.clock_out(uuid, double precision, double precision, double precision, text),
  public.save_entry(uuid, uuid, uuid, timestamptz, timestamptz, int, text), public.entry_history(uuid, uuid), public.decide_entries(uuid, uuid[], text, text),
  public.complete_task(uuid, uuid, text), public.undo_task(uuid, uuid),
  public.save_member(uuid, uuid, text, public.member_role, public.member_status), public.invite_member(uuid, uuid, text),
  public.remove_login(uuid, uuid), public.revoke_invitation(uuid), public.accept_invitation(text), public.export_my_data(uuid), public.anonymize_member(uuid, uuid) to authenticated;
-- nye funksjonar skal heller ikkje vere opne som standard
alter default privileges in schema public revoke execute on functions from public;
