-- OPPDIKTA testdata. Køyr aldri dette i produksjon. Krev at eigaren alt er sett opp (private.setup_owner).
do $$ declare o uuid; own uuid; a uuid; b uuid; c uuid; d uuid; loc uuid; s uuid; e uuid; i int; dt date := (now() at time zone 'Europe/Oslo')::date; x timestamptz; m uuid;
begin
  select id into o from public.organizations limit 1; select id into own from public.memberships where role = 'owner' limit 1;
  insert into public.memberships (organization_id, display_name, role) values (o, 'Berit Testleiar', 'manager') returning id into a;
  insert into public.memberships (organization_id, display_name) values (o, 'Jonas Prøvemann') returning id into b;
  insert into public.memberships (organization_id, display_name) values (o, 'Ida Eksempel') returning id into c;
  insert into public.memberships (organization_id, display_name) values (o, 'Ola Dømesen') returning id into d;
  insert into public.locations (organization_id, name, lat, lng, radius_m) values (o, 'Testbutikken', 59.7300, 5.9400, 100) returning id into loc;
  for i in 0..13 loop
    insert into public.shifts (organization_id, member_id, starts_at, ends_at, note) values
      (o, case when i % 2 = 0 then b else c end, (dt + i + time '08:00') at time zone 'Europe/Oslo', (dt + i + time '15:00') at time zone 'Europe/Oslo', null),
      (o, case when i % 3 = 0 then own when i % 3 = 1 then d else null end, (dt + i + time '15:00') at time zone 'Europe/Oslo', (dt + i + time '22:00') at time zone 'Europe/Oslo', case when i % 3 = 0 then 'Stenging' end);
  end loop;
  for i in 1..12 loop
    m := (array[b, c, d, own])[i % 4 + 1]; x := (dt - i + time '08:00') at time zone 'Europe/Oslo' + (i * 7 % 11) * interval '1 minute';
    insert into public.time_entries (organization_id, member_id, location_id, started_at, ended_at, status) values (o, m, loc, x, x + interval '7 hours' + (i * 13 % 23) * interval '1 minute', case when i > 7 then 'approved' else 'submitted' end::public.entry_status) returning id into e;
    insert into public.breaks (organization_id, time_entry_id, started_at, ended_at) values (o, e, x + interval '3 hours', x + interval '3 hours 25 minutes');
  end loop;
  insert into public.tasks (organization_id, title, detail, weekday, part, important, sort) values (o, 'Sjekk datoar på mjølk og pålegg', 'Det som går ut i dag, skal frå hylla.', 0, 'day', true, 1), (o, 'Vask kaffimaskina', null, 0, 'day', false, 2), (o, 'Fyll på brus og is', null, 0, null, false, 3), (o, 'Vask golv i butikken', null, 0, 'evening', false, 4), (o, 'Tøm søppel ute', null, 0, 'evening', false, 5), (o, 'Lås bakdøra', null, 0, 'evening', true, 6);
  insert into public.announcements (organization_id, body) values (o, 'Dette er ein testbeskjed: ny kaffileverandør frå måndag.');
end $$;
