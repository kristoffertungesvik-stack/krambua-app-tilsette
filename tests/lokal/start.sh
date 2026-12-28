#!/usr/bin/env bash
# Startar ein komplett lokal kopi av bakdelen: PostgreSQL + ekte Supabase Auth + PostgREST + ein liten port som bind dei saman.
# Krev PGHOST/PGPORT/PGUSER, og AUTH_DIR og POSTGREST (stiane til programma). Ingenting her rører produksjon.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${DB:-krambua_lokal}; SECRET=${SECRET:-lokal-hemmeleg-berre-for-test-0123456789}; export SECRET
dropdb --if-exists --force "$DB"; createdb "$DB"; psql -qX -d "$DB" -v ON_ERROR_STOP=1 -f tests/lokal/roller.sql
URL="postgres://supabase_auth_admin@localhost:${PGPORT}/${DB}?sslmode=disable"
export GOTRUE_DB_DRIVER=postgres DATABASE_URL="$URL" GOTRUE_DB_DATABASE_URL="$URL" API_EXTERNAL_URL=http://127.0.0.1:8800/auth/v1 GOTRUE_API_HOST=127.0.0.1 PORT=9999 GOTRUE_SITE_URL=http://127.0.0.1:8801/krambua-app-tilsette/ \
  GOTRUE_JWT_SECRET="$SECRET" GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_EXP=3600 GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_PASSWORD_MIN_LENGTH=10 \
  GOTRUE_MFA_TOTP_ENROLL_ENABLED=true GOTRUE_MFA_TOTP_VERIFY_ENABLED=true GOTRUE_LOG_LEVEL=warn GOTRUE_DB_MIGRATIONS_PATH="$AUTH_DIR/migrations"
"$AUTH_DIR/auth" migrate >/tmp/auth-migrate.log 2>&1 || { tail -5 /tmp/auth-migrate.log; exit 1; }
for f in supabase/migrations/*.sql; do psql -qX -d "$DB" -v ON_ERROR_STOP=1 -f "$f"; done
"$AUTH_DIR/auth" serve >/tmp/auth.log 2>&1 & echo $! > /tmp/krambua-pids
PGRST_DB_URI="postgres://authenticator@localhost:${PGPORT}/${DB}" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$SECRET" PGRST_SERVER_PORT=3300 "$POSTGREST" >/tmp/pgrst.log 2>&1 & echo $! >> /tmp/krambua-pids
node tests/lokal/port.mjs >/tmp/port.log 2>&1 & echo $! >> /tmp/krambua-pids
for i in $(seq 40); do curl -sf --noproxy 127.0.0.1 http://127.0.0.1:8800/auth/v1/health >/dev/null && curl -sf --noproxy 127.0.0.1 http://127.0.0.1:3300/ >/dev/null && { echo klar; exit 0; }; sleep .25; done; echo "kom ikkje opp"; exit 1
