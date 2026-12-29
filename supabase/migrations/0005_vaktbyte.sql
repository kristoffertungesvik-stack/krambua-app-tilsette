-- Vaktbyte. Gangen: nokon tilbyr ei vakt → ein annan seier ja → leiar godkjenner → då først blir vaktplanen endra.
--   offered  ligg ute til alle
--   asked    spurt éin bestemt person, ventar på svar
--   waiting  begge er einige, ventar på leiar
create table public.shift_swaps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shift_id uuid not null,
  from_member uuid,                    -- tom når vakta var ledig frå før
  to_member uuid,
  return_shift_id uuid,                -- vakta from_member vil ha igjen (tom = gir berre bort)
  to_all boolean not null default false,
  status text not null check (status in ('offered','asked','waiting','approved','declined','rejected','cancelled')),
  comment text check (char_length(comment) <= 300),
  decided_by uuid, decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, shift_id) references public.shifts(organization_id, id) on delete cascade,
  foreign key (organization_id, return_shift_id) references public.shifts(organization_id, id) on delete cascade,
  foreign key (organization_id, from_member) references public.memberships(organization_id, id),
  foreign key (organization_id, to_member) references public.memberships(organization_id, id),
  check (return_shift_id is distinct from shift_id)
);
create unique index eitt_byte_om_gongen on public.shift_swaps (shift_id) where status in ('offered','asked','waiting');
create index on public.shift_swaps (organization_id, status);
create trigger audit after insert or update or delete on public.shift_swaps for each row execute function private.audit();

alter table public.shift_swaps enable row level security;
revoke all on public.shift_swaps from anon, authenticated;
grant select on public.shift_swaps to authenticated;
create policy les on public.shift_swaps for select to authenticated using (private.is_admin(organization_id)
  or private.my_member(organization_id) in (from_member, to_member) or (status = 'offered' and private.is_member(organization_id)));

create function private.swap_busy(p_shift uuid, p_skip uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shift_swaps where id is distinct from p_skip and status in ('offered','asked','waiting') and (shift_id = p_shift or (return_shift_id = p_shift and status = 'waiting')));
$$;
-- har personen ei anna vakt på same tid? (p_out er vakta personen gir frå seg)
create function private.shift_clash(p_member uuid, p_shift uuid, p_out uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shifts a join public.shifts b on b.id = p_shift where a.member_id = p_member and a.id <> p_shift and a.id is distinct from p_out and a.starts_at < b.ends_at and a.ends_at > b.starts_at);
$$;
create function private.own_future(p_org uuid, p_shift uuid, p_member uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shifts where id = p_shift and organization_id = p_org and member_id is not distinct from p_member and published and starts_at > now());
$$;

-- Tilby mi vakt. p_to tom = alle. p_return = vakta eg vil ha igjen frå p_to.
create function public.offer_shift(p_org uuid, p_shift uuid, p_to uuid default null, p_return uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); r uuid;
begin
  perform private.rate_limit('swap', 30, interval '10 minutes');
  perform 1 from public.shifts where id in (p_shift, p_return) order by id for update;
  if not private.own_future(p_org, p_shift, me) then raise exception 'BAD_SHIFT'; end if;
  if private.swap_busy(p_shift, null) then raise exception 'SWAP_BUSY'; end if;
  if p_to is null then
    if p_return is not null then raise exception 'BAD_SHIFT'; end if;
  else
    if p_to = me or not exists (select 1 from public.memberships where id = p_to and organization_id = p_org and status = 'active') then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
    if p_return is not null then
      if not private.own_future(p_org, p_return, p_to) then raise exception 'BAD_SHIFT'; end if;
      if private.swap_busy(p_return, null) then raise exception 'SWAP_BUSY'; end if;
      if private.shift_clash(me, p_return, p_shift) then raise exception 'SHIFT_CLASH'; end if;
    end if;
    if private.shift_clash(p_to, p_shift, p_return) then raise exception 'SHIFT_CLASH_OTHER'; end if;
  end if;
  insert into public.shift_swaps (organization_id, shift_id, from_member, to_member, return_shift_id, to_all, status)
    values (p_org, p_shift, me, p_to, p_return, p_to is null, case when p_to is null then 'offered' else 'asked' end) returning id into r;
  return r;
end $$;

-- Ta ei vakt som var ledig frå før (utan person)
create function public.take_shift(p_org uuid, p_shift uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); r uuid;
begin
  perform private.rate_limit('swap', 30, interval '10 minutes');
  perform 1 from public.shifts where id = p_shift for update;
  if not private.own_future(p_org, p_shift, null) then raise exception 'BAD_SHIFT'; end if;
  if private.swap_busy(p_shift, null) then raise exception 'SWAP_BUSY'; end if;
  if private.shift_clash(me, p_shift, null) then raise exception 'SHIFT_CLASH'; end if;
  insert into public.shift_swaps (organization_id, shift_id, to_member, to_all, status) values (p_org, p_shift, me, true, 'waiting') returning id into r;
  return r;
end $$;

-- Svar på eit tilbod: den som er spurd, eller kven som helst når det ligg ute til alle
create function public.answer_swap(p_org uuid, p_id uuid, p_yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); s public.shift_swaps;
begin
  perform private.rate_limit('swap', 30, interval '10 minutes');
  select * into s from public.shift_swaps where id = p_id and organization_id = p_org for update;
  if s.id is null or s.from_member = me or (s.status = 'asked' and s.to_member <> me) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if s.status not in ('offered','asked') then raise exception 'SWAP_GONE'; end if;
  if not p_yes then
    if s.status = 'asked' then update public.shift_swaps set status = 'declined', updated_at = now() where id = p_id; end if;
    return;
  end if;
  if not private.own_future(p_org, s.shift_id, s.from_member) or (s.return_shift_id is not null and not private.own_future(p_org, s.return_shift_id, me)) then raise exception 'SWAP_GONE'; end if;
  if s.return_shift_id is not null and private.swap_busy(s.return_shift_id, s.id) then raise exception 'SWAP_BUSY'; end if;
  if private.shift_clash(me, s.shift_id, s.return_shift_id) then raise exception 'SHIFT_CLASH'; end if;
  update public.shift_swaps set to_member = me, status = 'waiting', updated_at = now() where id = p_id;
end $$;

-- Trekkje tilbodet, eller ombestemme seg før leiaren har godkjent
create function public.cancel_swap(p_org uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); s public.shift_swaps;
begin
  select * into s from public.shift_swaps where id = p_id and organization_id = p_org for update;
  if s.id is null or not (me is not distinct from s.from_member or (s.status = 'waiting' and s.to_member = me)) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if s.status not in ('offered','asked','waiting') then raise exception 'SWAP_GONE'; end if;
  if s.to_member = me and s.from_member is not null and s.to_all then update public.shift_swaps set status = 'offered', to_member = null, updated_at = now() where id = p_id;   -- ligg ute til alle att
  else update public.shift_swaps set status = 'cancelled', updated_at = now() where id = p_id; end if;
end $$;

create function public.decide_swap(p_org uuid, p_id uuid, p_yes boolean, p_comment text default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_org); s public.shift_swaps;
begin
  select * into s from public.shift_swaps where id = p_id and organization_id = p_org for update;
  if s.id is null then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if s.status <> 'waiting' then raise exception 'SWAP_GONE'; end if;
  if me in (s.from_member, s.to_member) and not private.is_owner(p_org) then raise exception 'OWN_SWAP'; end if;
  if not p_yes then update public.shift_swaps set status = 'rejected', comment = nullif(left(trim(p_comment), 300), ''), decided_by = me, decided_at = now(), updated_at = now() where id = p_id; return; end if;
  perform 1 from public.shifts where id in (s.shift_id, s.return_shift_id) order by id for update;
  if not private.own_future(p_org, s.shift_id, s.from_member) or (s.return_shift_id is not null and not private.own_future(p_org, s.return_shift_id, s.to_member)) then raise exception 'SWAP_GONE'; end if;
  if private.shift_clash(s.to_member, s.shift_id, s.return_shift_id) or (s.return_shift_id is not null and private.shift_clash(s.from_member, s.return_shift_id, s.shift_id)) then raise exception 'SHIFT_CLASH_OTHER'; end if;
  update public.shift_swaps set status = 'approved', decided_by = me, decided_at = now(), updated_at = now() where id = p_id;
  perform set_config('app.reason', 'Vaktbyte', true);
  update public.shifts set member_id = s.to_member where id = s.shift_id;
  if s.return_shift_id is not null then update public.shifts set member_id = s.from_member where id = s.return_shift_id; end if;
end $$;

-- Flyttar leiaren vakta til ein annan eller endrar tida, fell opne førespurnader bort
create function private.shift_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.member_id is distinct from new.member_id or old.starts_at <> new.starts_at or old.ends_at <> new.ends_at then
    update public.shift_swaps set status = 'cancelled', updated_at = now() where status in ('offered','asked','waiting') and new.id in (shift_id, return_shift_id);
  end if;
  return new;
end $$;
create trigger shift_changed after update on public.shifts for each row execute function private.shift_changed();

-- Alt som gjeld meg (eller alt, for leiar): opne førespurnader, og svar frå dei siste sju dagane
create function public.swap_overview(p_org uuid) returns table (id uuid, status text, to_all boolean, from_member uuid, to_member uuid, comment text, updated_at timestamptz, shift_id uuid, s_from timestamptz, s_to timestamptz, return_shift_id uuid, r_from timestamptz, r_to timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); adm boolean := private.is_admin(p_org);
begin
  return query select w.id, w.status, w.to_all, w.from_member, w.to_member, w.comment, w.updated_at, w.shift_id, s.starts_at, s.ends_at, w.return_shift_id, r.starts_at, r.ends_at
    from public.shift_swaps w join public.shifts s on s.id = w.shift_id left join public.shifts r on r.id = w.return_shift_id
    where w.organization_id = p_org and (adm or me in (w.from_member, w.to_member) or w.status = 'offered')
      and ((w.status in ('offered','asked','waiting') and s.starts_at > now()) or (w.status in ('approved','declined','rejected') and w.updated_at > now() - interval '7 days' and me in (w.from_member, w.to_member)))
    order by s.starts_at;
end $$;

revoke execute on all functions in schema public, private from public, anon;
revoke execute on function private.swap_busy(uuid, uuid), private.shift_clash(uuid, uuid, uuid), private.own_future(uuid, uuid, uuid), private.shift_changed() from authenticated;
grant execute on function public.offer_shift(uuid, uuid, uuid, uuid), public.take_shift(uuid, uuid), public.answer_swap(uuid, uuid, boolean), public.cancel_swap(uuid, uuid), public.decide_swap(uuid, uuid, boolean, text), public.swap_overview(uuid) to authenticated;
