-- Hentar inn data frå den gamle appen. Berre eigar med tofaktor. Kan køyrast fleire gonger: det som alt er inne, blir ikkje rørt.
create function public.import_legacy(p_org uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int; c jsonb := '{}'; mid uuid; before int;
begin
  perform private.require_admin(p_org);
  if not private.is_owner(p_org) then raise exception 'NO_ACCESS' using errcode = '42501'; end if;
  if p_data ->> 'format' is distinct from 'krambua-1' then raise exception 'BAD_FILE'; end if;
  perform set_config('app.reason', 'Henta frå den gamle appen', true);

  n := 0;
  for r in select * from jsonb_array_elements(coalesce(p_data -> 'members', '[]')) loop
    if exists (select 1 from public.memberships where organization_id = p_org and legacy_person_id = r ->> 'pid') then continue; end if;
    -- same førenamn og ikkje kopla frå før: same person (til dømes eigaren, som alt finst)
    select id into mid from public.memberships where organization_id = p_org and legacy_person_id is null
      and lower(split_part(display_name, ' ', 1)) = lower(split_part(r ->> 'name', ' ', 1)) order by created_at limit 1;
    if mid is not null then update public.memberships set legacy_person_id = r ->> 'pid' where id = mid;
    else insert into public.memberships (organization_id, display_name, legacy_person_id) values (p_org, r ->> 'name', r ->> 'pid'); end if;
    n := n + 1;
  end loop;
  c := c || jsonb_build_object('members', n);

  insert into public.tasks (organization_id, legacy_key, title, detail, weekday, part, important, cleaning, sort)
    select p_org, x ->> 'key', left(x ->> 'title', 200), left(x ->> 'detail', 1000), (x ->> 'weekday')::smallint, x ->> 'part', coalesce((x ->> 'important')::boolean, false), coalesce((x ->> 'cleaning')::boolean, false), (x ->> 'sort')::int
    from jsonb_array_elements(coalesce(p_data -> 'tasks', '[]')) x on conflict do nothing;
  get diagnostics n = row_count; c := c || jsonb_build_object('tasks', n);

  insert into public.task_completions (organization_id, legacy_key, task_id, title, day, member_id, done_by_name, completed_at, comment)
    select p_org, x ->> 'key', t.id, left(x ->> 'title', 200), (x ->> 'day')::date, m.id, x ->> 'name', (x ->> 'at')::timestamptz, left(x ->> 'comment', 1000)
    from jsonb_array_elements(coalesce(p_data -> 'completions', '[]')) x
    left join public.tasks t on t.organization_id = p_org and t.legacy_key = x ->> 'task'
    left join public.memberships m on m.organization_id = p_org and m.legacy_person_id = x ->> 'pid' on conflict do nothing;
  get diagnostics n = row_count; c := c || jsonb_build_object('completions', n);

  insert into public.shifts (organization_id, legacy_key, member_id, starts_at, ends_at)
    select p_org, x ->> 'key', m.id, (x ->> 'from')::timestamptz, (x ->> 'to')::timestamptz
    from jsonb_array_elements(coalesce(p_data -> 'shifts', '[]')) x join public.memberships m on m.organization_id = p_org and m.legacy_person_id = x ->> 'pid' on conflict do nothing;
  get diagnostics n = row_count; c := c || jsonb_build_object('shifts', n);

  insert into public.legacy_records (organization_id, kind, key, payload)
    select p_org, x ->> 'kind', x ->> 'key', x -> 'payload' from jsonb_array_elements(coalesce(p_data -> 'records', '[]')) x on conflict do nothing;
  get diagnostics n = row_count; c := c || jsonb_build_object('records', n);

  if p_data ->> 'message' is not null and not exists (select 1 from public.announcements where organization_id = p_org) then
    insert into public.announcements (organization_id, body) values (p_org, left(p_data ->> 'message', 4000));
    c := c || jsonb_build_object('message', 1);
  end if;
  return c;
end $$;
revoke execute on function public.import_legacy(uuid, jsonb) from public, anon;
grant execute on function public.import_legacy(uuid, jsonb) to authenticated;
