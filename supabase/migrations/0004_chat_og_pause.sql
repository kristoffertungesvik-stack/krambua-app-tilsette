-- Krambua chat (felles gruppe og meldingar mellom to), og val om pause i det heile skal stemplast.

-- ---------- pause ----------
-- Av som standard: på Krambua er ein oftast åleine på vakt og stemplar ikkje pause.
alter table public.organizations add column use_breaks boolean not null default false;
grant update (use_breaks) on public.organizations to authenticated;
create function private.breaks_allowed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not (select use_breaks from public.organizations where id = new.organization_id) then raise exception 'BREAKS_OFF'; end if;
  return new;
end $$;
create trigger breaks_allowed before insert on public.breaks for each row execute function private.breaks_allowed();

-- ---------- chat ----------
-- Eitt rom med kind = 'group' per verksemd (alle aktive er med), og eitt rom per par.
create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('group','direct')),
  member_a uuid, member_b uuid,
  created_at timestamptz not null default now(),
  check ((kind = 'group' and member_a is null and member_b is null) or (kind = 'direct' and member_a is not null and member_b is not null and member_a < member_b)),
  foreign key (organization_id, member_a) references public.memberships(organization_id, id) on delete cascade,
  foreign key (organization_id, member_b) references public.memberships(organization_id, id) on delete cascade,
  unique (organization_id, id)
);
create unique index eitt_grupperom on public.chat_rooms (organization_id) where kind = 'group';
create unique index eitt_rom_per_par on public.chat_rooms (member_a, member_b) where kind = 'direct';

create table public.chat_messages (
  id uuid primary key,                       -- laga på telefonen, så eit nytt forsøk ikkje gir dobbel melding
  organization_id uuid not null,
  room_id uuid not null,
  member_id uuid not null,
  body text not null check (char_length(body) <= 2000),
  important boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  check (deleted_at is not null or char_length(trim(body)) > 0),
  foreign key (organization_id, room_id) references public.chat_rooms(organization_id, id) on delete cascade,
  foreign key (organization_id, member_id) references public.memberships(organization_id, id)
);
create index on public.chat_messages (room_id, created_at desc);

create table public.chat_reads (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  member_id uuid not null references public.memberships(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (room_id, member_id)
);

-- Kven som ser eit rom. Merk: ingen unntak for leiar eller eigar. Ei melding mellom to er berre for dei to.
create function private.in_room(p_room uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chat_rooms r where r.id = p_room
    and private.my_member(r.organization_id) is not null and (r.kind = 'group' or private.my_member(r.organization_id) in (r.member_a, r.member_b)));
$$;

alter table public.chat_rooms enable row level security; alter table public.chat_messages enable row level security; alter table public.chat_reads enable row level security;
revoke all on public.chat_rooms, public.chat_messages, public.chat_reads from anon, authenticated;
grant select on public.chat_rooms, public.chat_messages, public.chat_reads to authenticated;
create policy les on public.chat_rooms for select to authenticated using (private.in_room(id));
create policy les on public.chat_messages for select to authenticated using (private.in_room(room_id));
create policy eigen on public.chat_reads for select to authenticated using (exists (select 1 from public.memberships m where m.id = member_id and m.user_id = auth.uid()));

-- p_to: null = Krambua chat (alle), elles personen meldinga er til. Returnerer rommet.
create function public.send_message(p_org uuid, p_id uuid, p_to uuid, p_body text, p_important boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); room uuid; b text := trim(coalesce(p_body, '')); imp boolean := coalesce(p_important, false);
begin
  if exists (select 1 from public.chat_messages where id = p_id and member_id = me) then return (select room_id from public.chat_messages where id = p_id); end if;
  perform private.rate_limit('chat', 40, interval '1 minute');
  if b = '' then raise exception 'EMPTY'; end if;
  if char_length(b) > 2000 then raise exception 'TOO_LONG_TEXT'; end if;
  if p_to is null then
    if imp then perform private.require_admin(p_org); end if;
    insert into public.chat_rooms (organization_id, kind) values (p_org, 'group') on conflict do nothing;
    select id into room from public.chat_rooms where organization_id = p_org and kind = 'group';
  else
    imp := false;
    if p_to = me or not exists (select 1 from public.memberships where id = p_to and organization_id = p_org and status = 'active') then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
    insert into public.chat_rooms (organization_id, kind, member_a, member_b) values (p_org, 'direct', least(me, p_to), greatest(me, p_to)) on conflict do nothing;
    select id into room from public.chat_rooms where member_a = least(me, p_to) and member_b = greatest(me, p_to);
  end if;
  insert into public.chat_messages (id, organization_id, room_id, member_id, body, important) values (p_id, p_org, room, me, b, imp);
  -- viktige meldingar til alle står òg på heimskjermen til leiaren fjernar dei
  if imp then insert into public.announcements (organization_id, body) values (p_org, b); end if;
  insert into public.chat_reads (room_id, member_id, last_read_at) values (room, me, clock_timestamp()) on conflict (room_id, member_id) do update set last_read_at = excluded.last_read_at;
  return room;
end $$;

create function public.mark_read(p_room uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid;
begin
  if not private.in_room(p_room) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  select private.my_member(organization_id) into me from public.chat_rooms where id = p_room;
  insert into public.chat_reads (room_id, member_id, last_read_at) values (p_room, me, clock_timestamp()) on conflict (room_id, member_id) do update set last_read_at = excluded.last_read_at;
end $$;

-- Eiga melding kan alltid slettast. Leiar kan i tillegg fjerne meldingar i fellesgruppa. Teksten blir borte, ikkje berre gøymd.
create function public.delete_message(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_id;
  if m.id is null or not private.in_room(m.room_id) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if m.member_id <> private.my_member(m.organization_id) and not (private.is_admin(m.organization_id) and exists (select 1 from public.chat_rooms where id = m.room_id and kind = 'group')) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if m.important then delete from public.announcements where organization_id = m.organization_id and body = m.body; end if;
  update public.chat_messages set body = '', important = false, deleted_at = now() where id = p_id;
end $$;

-- Lista over samtalar: siste melding og kor mange du ikkje har lese
create function public.chat_overview(p_org uuid) returns table (room_id uuid, kind text, other_id uuid, last_body text, last_at timestamptz, last_by uuid, last_deleted boolean, unread int)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); since timestamptz;
begin
  select created_at into since from public.memberships where id = me;
  return query select r.id, r.kind, case when r.member_a = me then r.member_b else r.member_a end, l.body, l.created_at, l.member_id, l.deleted_at is not null,
      (select count(*)::int from public.chat_messages x where x.room_id = r.id and x.member_id <> me and x.deleted_at is null and x.created_at > coalesce((select q.last_read_at from public.chat_reads q where q.room_id = r.id and q.member_id = me), since))
    from public.chat_rooms r left join lateral (select * from public.chat_messages m where m.room_id = r.id order by m.created_at desc limit 1) l on true
    where r.organization_id = p_org and (r.kind = 'group' or me in (r.member_a, r.member_b))
    order by r.kind = 'group' desc, l.created_at desc nulls last;
end $$;

-- innsyn og sletting skal gjelde chatten òg
create function private.my_messages(p_member uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('tid', m.created_at, 'til', r.kind, 'tekst', m.body) order by m.created_at), '[]') from public.chat_messages m join public.chat_rooms r on r.id = m.room_id where m.member_id = p_member and m.deleted_at is null;
$$;
alter function public.export_my_data(uuid) rename to export_core; alter function public.export_core(uuid) set schema private;
create function public.export_my_data(p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin return private.export_core(p_org) || jsonb_build_object('meldingar', private.my_messages(private.require_member(p_org))); end $$;
alter function public.anonymize_member(uuid, uuid) rename to anonymize_core; alter function public.anonymize_core(uuid, uuid) set schema private;
create function public.anonymize_member(p_org uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.anonymize_core(p_org, p_id);     -- sjekkar tilgangen
  update public.chat_messages set body = '', important = false, deleted_at = coalesce(deleted_at, now()) where member_id = p_id;
  delete from public.chat_rooms where kind = 'direct' and p_id in (member_a, member_b);
end $$;

revoke execute on all functions in schema public, private from public, anon;
revoke execute on function private.export_core(uuid), private.anonymize_core(uuid, uuid), private.my_messages(uuid), private.breaks_allowed() from authenticated;
grant execute on function private.in_room(uuid), public.send_message(uuid, uuid, uuid, text, boolean), public.mark_read(uuid), public.delete_message(uuid), public.chat_overview(uuid), public.export_my_data(uuid), public.anonymize_member(uuid, uuid) to authenticated;
