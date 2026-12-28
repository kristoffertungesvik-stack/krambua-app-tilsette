-- KRAMBUA fase 1: verksemd, tilsette, roller, stempling, timelister, oppgåver, revisjonslogg.
-- Prinsipp: alt er stengt som standard. Tilsette skriv berre gjennom funksjonar som sjekkar reglane på serveren.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------- typar ----------
create type public.member_role   as enum ('owner','manager','staff');
create type public.member_status as enum ('active','disabled');
create type public.entry_status  as enum ('open','submitted','approved','rejected','locked');
create type public.geo_result    as enum ('off','inside','outside','uncertain','unavailable');

-- ---------- tabellar ----------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  timezone text not null default 'Europe/Oslo',
  breaks_paid boolean not null default true,
  late_after_min int not null default 5 check (late_after_min between 0 and 120),
  early_in_min int not null default 15 check (early_in_min between 0 and 240),
  evening_from time not null default '18:00',
  gps_enabled boolean not null default false,
  gps_assessment text,
  gps_assessed_on date,
  gps_max_accuracy_m int not null default 100 check (gps_max_accuracy_m between 10 and 1000),
  created_at timestamptz not null default now(),
  -- GPS kan ikkje slåast på utan ei dokumentert vurdering
  constraint gps_krev_vurdering check (not gps_enabled or (char_length(trim(coalesce(gps_assessment,''))) >= 40 and gps_assessed_on is not null))
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  locale text not null default 'nn' check (locale in ('nn','nb','en')),
  created_at timestamptz not null default now()
);

-- Ein «membership» er den tilsette i verksemda. user_id er tom til personen har logga inn med invitasjon.
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(trim(display_name)) between 1 and 120),
  role public.member_role not null default 'staff',
  status public.member_status not null default 'active',
  legacy_person_id text,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id),
  unique (organization_id, legacy_person_id),
  unique (organization_id, id)
);
create index on public.memberships (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null,
  email text not null check (email = lower(trim(email)) and position('@' in email) > 1),
  code_hash text not null,
  failed_attempts int not null default 0,
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, member_id) references public.memberships(organization_id, id) on delete cascade
);
create index on public.invitations (email) where accepted_at is null and revoked_at is null;

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  address text,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  radius_m int not null default 100 check (radius_m between 25 and 5000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid,                       -- tom = ledig vakt
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text check (char_length(note) <= 200),
  published boolean not null default true,
  legacy_key text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours'),
  foreign key (organization_id, member_id) references public.memberships(organization_id, id),
  unique (organization_id, legacy_key),
  unique (organization_id, id)
);
create index on public.shifts (organization_id, starts_at);
create index on public.shifts (member_id, starts_at);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null,
  location_id uuid,
  shift_id uuid,
  started_at timestamptz not null,
  ended_at timestamptz,
  manual_break_min int not null default 0 check (manual_break_min between 0 and 600),
  status public.entry_status not null default 'open',
  source text not null default 'clock' check (source in ('clock','manual','import')),
  geo_in public.geo_result not null default 'off',
  geo_out public.geo_result,
  note text check (char_length(note) <= 500),
  edited boolean not null default false,
  decision_comment text check (char_length(decision_comment) <= 500),
  decided_by uuid,
  decided_at timestamptz,
  self_approved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or ended_at > started_at),
  check ((status = 'open') = (ended_at is null)),
  foreign key (organization_id, member_id) references public.memberships(organization_id, id),
  foreign key (organization_id, location_id) references public.locations(organization_id, id),
  foreign key (shift_id) references public.shifts(id) on delete set null,
  unique (organization_id, id)
);
create index on public.time_entries (organization_id, started_at);
create index on public.time_entries (member_id, started_at);
create unique index ei_open_stempling on public.time_entries (member_id) where ended_at is null;

create table public.breaks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  time_entry_id uuid not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check (ended_at is null or ended_at >= started_at),
  foreign key (organization_id, time_entry_id) references public.time_entries(organization_id, id) on delete cascade
);
create index on public.breaks (time_entry_id);
create unique index ein_open_pause on public.breaks (time_entry_id) where ended_at is null;

create table public.clock_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null,
  time_entry_id uuid,
  kind text not null check (kind in ('in','out','break_start','break_end')),
  at timestamptz not null default now(),
  geo public.geo_result not null default 'off'
);
create index on public.clock_events (organization_id, at);

create table public.timesheet_approvals (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  time_entry_id uuid not null,
  action text not null check (action in ('approve','reject','reopen','lock')),
  comment text,
  by_member uuid,
  at timestamptz not null default now(),
  foreign key (organization_id, time_entry_id) references public.time_entries(organization_id, id) on delete cascade
);
create index on public.timesheet_approvals (time_entry_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  detail text check (char_length(detail) <= 1000),
  weekday smallint not null default 0 check (weekday between 0 and 7),    -- 0 = kvar dag, 1–7 = måndag–sundag
  part text check (part in ('day','evening')),                              -- tom = heile dagen
  important boolean not null default false,
  cleaning boolean not null default false,
  sort int not null default 0,
  active boolean not null default true,
  legacy_key text,
  created_at timestamptz not null default now(),
  unique (organization_id, legacy_key),
  unique (organization_id, id)
);

create table public.task_completions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid,
  title text not null,                      -- slik oppgåva heitte då ho vart gjord
  day date not null,
  member_id uuid,
  done_by_name text not null,
  completed_at timestamptz not null default now(),
  time_entry_id uuid,
  comment text check (char_length(comment) <= 1000),
  legacy_key text,
  foreign key (organization_id, task_id) references public.tasks(organization_id, id),
  foreign key (organization_id, member_id) references public.memberships(organization_id, id),
  foreign key (time_entry_id) references public.time_entries(id) on delete set null,
  unique (organization_id, legacy_key)
);
create unique index ei_avkryssing_per_dag on public.task_completions (task_id, day) where task_id is not null;
create index on public.task_completions (organization_id, day);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Data frå den gamle appen som får eigne tabellar i seinare fasar. Ingenting går tapt undervegs.
create table public.legacy_records (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null,
  key text not null,
  payload jsonb not null,
  unique (organization_id, kind, key)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid,
  at timestamptz not null default now(),
  actor_user uuid,
  actor_name text,
  action text not null,
  table_name text not null,
  row_id text,
  old_values jsonb,
  new_values jsonb,
  reason text
);
create index on public.audit_logs (organization_id, at desc);

create table private.rate_limits (
  key text not null,
  at timestamptz not null default clock_timestamp()
);
create index on private.rate_limits (key, at);

-- ---------- hjelpefunksjonar for tilgang ----------
create function private.my_member(p_org uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.memberships where organization_id = p_org and user_id = auth.uid() and status = 'active';
$$;
create function private.my_role(p_org uuid) returns public.member_role language sql stable security definer set search_path = '' as $$
  select role from public.memberships where organization_id = p_org and user_id = auth.uid() and status = 'active';
$$;
create function private.has_2fa() returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
create function private.is_member(p_org uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.my_member(p_org) is not null;
$$;
-- Leiar og eigar har berre administrasjonsrett når økta er stadfesta med tofaktor
create function private.is_admin(p_org uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role(p_org) in ('owner','manager'), false) and private.has_2fa();
$$;
create function private.is_owner(p_org uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role(p_org) = 'owner', false) and private.has_2fa();
$$;

create function private.rate_limit(p_what text, p_max int, p_window interval) returns void language plpgsql security definer set search_path = '' as $$
declare k text := p_what || ':' || coalesce(auth.uid()::text, 'anon');
begin
  delete from private.rate_limits where at < clock_timestamp() - interval '1 day';
  if (select count(*) from private.rate_limits where key = k and at > clock_timestamp() - p_window) >= p_max then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into private.rate_limits (key) values (k);
end $$;

-- ---------- revisjonslogg ----------
create function private.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; r jsonb; org uuid; hide text[] := array['code_hash','updated_at'];
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old) - hide; end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new) - hide; end if;
  if tg_op = 'UPDATE' then
    if o = n then return new; end if;
    -- berre felta som faktisk er endra
    select jsonb_object_agg(key, value) into r from jsonb_each(o) where value is distinct from n -> key;
    select jsonb_object_agg(key, value) into n from jsonb_each(n) where value is distinct from o -> key;
    o := r;
  end if;
  r := coalesce(to_jsonb(new), to_jsonb(old));
  org := case when tg_table_name = 'organizations' then (r ->> 'id')::uuid else (r ->> 'organization_id')::uuid end;
  insert into public.audit_logs (organization_id, actor_user, actor_name, action, table_name, row_id, old_values, new_values, reason)
  values (org, auth.uid(),
    (select display_name from public.memberships where organization_id = org and user_id = auth.uid()),
    lower(tg_op), tg_table_name, r ->> 'id', o, n, nullif(current_setting('app.reason', true), ''));
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['organizations','memberships','invitations','locations','shifts','time_entries','breaks','tasks','announcements'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
  execute 'create trigger audit after delete on public.task_completions for each row execute function private.audit()';
end $$;

-- loggen kan ikkje endrast eller slettast, heller ikkje av eigaren gjennom appen
create function private.append_only() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'APPEND_ONLY'; end $$;
create trigger append_only before update or delete on public.audit_logs for each row execute function private.append_only();

-- verksemda skal alltid ha minst éin aktiv eigar
create function private.keep_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and old.status = 'active' and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active') then
    if exists (select 1 from public.organizations where id = old.organization_id)
       and not exists (select 1 from public.memberships where organization_id = old.organization_id and id <> old.id and role = 'owner' and status = 'active') then
      raise exception 'LAST_OWNER';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger keep_owner before update or delete on public.memberships for each row execute function private.keep_owner();

create function private.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles (id) values (new.id) on conflict do nothing; return new; end $$;
create trigger ny_brukar after insert on auth.users for each row execute function private.new_user();

-- ---------- Row Level Security ----------
do $$ declare t text; begin
  foreach t in array array['organizations','profiles','memberships','invitations','locations','shifts','time_entries','breaks','clock_events','timesheet_approvals','tasks','task_completions','announcements','legacy_records','audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
alter table private.rate_limits enable row level security;

grant select on public.organizations, public.profiles, public.memberships, public.locations, public.shifts, public.time_entries,
  public.breaks, public.clock_events, public.timesheet_approvals, public.tasks, public.task_completions, public.announcements,
  public.legacy_records, public.audit_logs to authenticated;
grant select (id, organization_id, member_id, email, expires_at, accepted_at, revoked_at, created_at) on public.invitations to authenticated;
grant update (locale) on public.profiles to authenticated;
grant insert, update, delete on public.locations, public.shifts, public.announcements to authenticated;
grant insert, update on public.tasks to authenticated;
grant update (name, breaks_paid, late_after_min, early_in_min, evening_from, gps_enabled, gps_assessment, gps_assessed_on, gps_max_accuracy_m) on public.organizations to authenticated;

create policy les on public.organizations for select to authenticated using (private.is_member(id));
create policy endre on public.organizations for update to authenticated using (private.is_owner(id)) with check (private.is_owner(id));

create policy eigen on public.profiles for select to authenticated using (id = auth.uid());
create policy eigen_endre on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy les on public.memberships for select to authenticated using (user_id = auth.uid() or private.is_member(organization_id));
create policy les on public.invitations for select to authenticated using (private.is_admin(organization_id));

create policy les on public.locations for select to authenticated using (private.is_member(organization_id));
create policy skriv on public.locations for all to authenticated using (private.is_owner(organization_id)) with check (private.is_owner(organization_id));

create policy les on public.shifts for select to authenticated using ((published and private.is_member(organization_id)) or private.is_admin(organization_id));
create policy skriv on public.shifts for all to authenticated using (private.is_admin(organization_id)) with check (private.is_admin(organization_id));

create policy les on public.time_entries for select to authenticated using (member_id = private.my_member(organization_id) or private.is_admin(organization_id));
create policy les on public.breaks for select to authenticated using (private.is_admin(organization_id)
  or exists (select 1 from public.time_entries e where e.id = time_entry_id and e.member_id = private.my_member(e.organization_id)));
create policy les on public.clock_events for select to authenticated using (member_id = private.my_member(organization_id) or private.is_admin(organization_id));
create policy les on public.timesheet_approvals for select to authenticated using (private.is_admin(organization_id)
  or exists (select 1 from public.time_entries e where e.id = time_entry_id and e.member_id = private.my_member(e.organization_id)));

create policy les on public.tasks for select to authenticated using (private.is_member(organization_id));
create policy ny on public.tasks for insert to authenticated with check (private.is_admin(organization_id));
create policy endre on public.tasks for update to authenticated using (private.is_admin(organization_id)) with check (private.is_admin(organization_id));
create policy les on public.task_completions for select to authenticated using (private.is_member(organization_id));

create policy les on public.announcements for select to authenticated using (private.is_member(organization_id));
create policy skriv on public.announcements for all to authenticated using (private.is_admin(organization_id)) with check (private.is_admin(organization_id));

create policy les on public.legacy_records for select to authenticated using (private.is_admin(organization_id));
create policy les on public.audit_logs for select to authenticated using (private.is_owner(organization_id));
