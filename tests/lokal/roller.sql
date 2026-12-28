-- Berre for lokal testing: rollene Supabase har frå før. Auth-tabellane lagar den ekte innloggingstenesta (supabase/auth) sjølv.
create schema if not exists auth authorization postgres;
do $$ begin
  create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
do $$ begin create role authenticator login noinherit; exception when duplicate_object then null; end $$;
do $$ begin create role supabase_auth_admin login superuser; exception when duplicate_object then null; end $$;
alter role supabase_auth_admin set search_path = auth;
grant anon, authenticated, service_role to authenticator;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
