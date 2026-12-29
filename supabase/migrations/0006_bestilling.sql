-- Varer som må bestillast: skann strekkode, søk i varelista, eller legg til ei ny vare.
create table public.products (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  ean text check (ean ~ '^[1-9][0-9]{0,13}$'),        -- utan nullar framme, så same vare ikkje kjem to gonger
  name text not null check (char_length(trim(name)) between 1 and 160),
  learned boolean not null default false,             -- lagt til av tilsette, ikkje frå kassa
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (organization_id, ean)
);
create index on public.products (organization_id, lower(name));

create table public.order_items (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  ean text,
  added_by uuid, added_by_name text not null, added_at timestamptz not null default now(),
  ordered_by uuid, ordered_by_name text, ordered_at timestamptz,
  legacy_key text,
  foreign key (organization_id, added_by) references public.memberships(organization_id, id),
  foreign key (organization_id, ordered_by) references public.memberships(organization_id, id),
  unique (organization_id, legacy_key)
);
create index on public.order_items (organization_id, ordered_at);

alter table public.products enable row level security; alter table public.order_items enable row level security;
revoke all on public.products, public.order_items from anon, authenticated;
grant select on public.products, public.order_items to authenticated;
create policy les on public.products for select to authenticated using (private.is_member(organization_id));
create policy les on public.order_items for select to authenticated using (private.is_member(organization_id));

create function private.norm_ean(p text) returns text language sql immutable set search_path = '' as $$ select nullif(ltrim(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '0'), '') $$;

-- Treff på alle orda, i kva rekkjefølgje som helst. Varer som startar med søket, kjem først.
create function public.search_products(p_org uuid, p_q text) returns table (ean text, name text) language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); q text := lower(trim(left(coalesce(p_q, ''), 60))); w text[];
begin
  if char_length(q) < 2 then return; end if;
  w := array(select '%' || replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') || '%' from regexp_split_to_table(q, '\s+') x);
  return query select p.ean, p.name from public.products p where p.organization_id = p_org and (lower(p.name) like all (w) or p.ean = private.norm_ean(q))
    order by position(q in lower(p.name)) <> 1, char_length(p.name), p.name limit 12;
end $$;
create function public.find_product(p_org uuid, p_ean text) returns text language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org);
begin return (select name from public.products where organization_id = p_org and ean = private.norm_ean(p_ean)); end $$;

-- Returnerer 'ok' eller 'dup' (står alt på lista). Ukjend strekkode med namn blir lært til neste gong.
create function public.add_order(p_org uuid, p_id uuid, p_name text, p_ean text default null) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org); n text := left(trim(coalesce(p_name, '')), 160); e text := private.norm_ean(p_ean);
begin
  perform private.rate_limit('order', 120, interval '10 minutes');
  if n = '' then raise exception 'NEED_NAME'; end if;
  if e is not null and char_length(e) > 14 then raise exception 'BAD_EAN'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 11));
  delete from public.order_items where organization_id = p_org and ordered_at < now() - interval '5 days';    -- bestilte varer forsvinn etter 5 dagar
  if exists (select 1 from public.order_items where organization_id = p_org and ordered_at is null and id <> p_id and ((e is not null and ean = e) or lower(name) = lower(n))) then return 'dup'; end if;
  if e is not null then insert into public.products (organization_id, ean, name, learned, created_by) values (p_org, e, n, true, me) on conflict do nothing; end if;
  insert into public.order_items (id, organization_id, name, ean, added_by, added_by_name) values (p_id, p_org, n, e, me, (select display_name from public.memberships where id = me)) on conflict do nothing;
  return 'ok';
end $$;

create function public.set_ordered(p_org uuid, p_ids uuid[], p_yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org);
begin
  perform private.rate_limit('order', 120, interval '10 minutes');
  update public.order_items set ordered_at = case when p_yes then now() end, ordered_by = case when p_yes then me end, ordered_by_name = case when p_yes then (select display_name from public.memberships where id = me) end
    where organization_id = p_org and id = any(p_ids) and (ordered_at is null) = p_yes;
end $$;

create function public.remove_order(p_org uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(p_org);
begin
  delete from public.order_items where id = p_id and organization_id = p_org and ((added_by = me and ordered_at is null) or private.is_admin(p_org));
  if not found then raise exception 'NOT_YOURS_ORDER'; end if;
end $$;

-- Varelista frå kassa og bestillingane frå den gamle appen. Kan køyrast fleire gonger.
create function public.import_products(p_org uuid, p_products jsonb, p_orders jsonb default '[]') returns jsonb language plpgsql security definer set search_path = '' as $$
declare a int; b int;
begin
  perform private.require_admin(p_org);
  insert into public.products (organization_id, ean, name, learned) select distinct on (private.norm_ean(x ->> 'ean')) p_org, private.norm_ean(x ->> 'ean'), left(trim(x ->> 'name'), 160), coalesce((x ->> 'learned')::boolean, false)
    from jsonb_array_elements(coalesce(p_products, '[]')) x where char_length(private.norm_ean(x ->> 'ean')) between 1 and 14 and trim(coalesce(x ->> 'name', '')) <> ''
    on conflict (organization_id, ean) do update set name = excluded.name, learned = excluded.learned where products.name <> excluded.name and (products.learned or not excluded.learned);
  get diagnostics a = row_count;
  insert into public.order_items (id, organization_id, legacy_key, name, ean, added_by_name, added_at, ordered_by_name, ordered_at)
    select gen_random_uuid(), p_org, x ->> 'key', left(x ->> 'name', 160), private.norm_ean(x ->> 'ean'), coalesce(x ->> 'by', '–'), (x ->> 'at')::timestamptz, x ->> 'ordered_by', (x ->> 'ordered_at')::timestamptz
    from jsonb_array_elements(coalesce(p_orders, '[]')) x on conflict do nothing;
  get diagnostics b = row_count;
  return jsonb_build_object('products', a, 'orders', b);
end $$;

-- sletting av personopplysningar skal ta med namnet på bestillingane
alter function public.anonymize_member(uuid, uuid) rename to anonymize_chat; alter function public.anonymize_chat(uuid, uuid) set schema private;
create function public.anonymize_member(p_org uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.anonymize_chat(p_org, p_id);
  update public.order_items set added_by_name = 'Tidlegare tilsett' where added_by = p_id;
  update public.order_items set ordered_by_name = 'Tidlegare tilsett' where ordered_by = p_id;
end $$;

revoke execute on all functions in schema public, private from public, anon;
revoke execute on function private.norm_ean(text), private.anonymize_chat(uuid, uuid) from authenticated;
grant execute on function public.search_products(uuid, text), public.find_product(uuid, text), public.add_order(uuid, uuid, text, text), public.set_ordered(uuid, uuid[], boolean), public.remove_order(uuid, uuid), public.import_products(uuid, jsonb, jsonb), public.anonymize_member(uuid, uuid) to authenticated;
