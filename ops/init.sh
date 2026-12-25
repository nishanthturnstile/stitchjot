#!/bin/sh
set -eu
export APP_PASS="$(cat /run/secrets/stitch_app)" MIG_PASS="$(cat /run/secrets/stitch_migrate)"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app APP_PASS
\getenv mig MIG_PASS
CREATE ROLE stitch_migrate LOGIN PASSWORD :'mig';
CREATE ROLE stitch_app LOGIN PASSWORD :'app';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CREATE, USAGE ON SCHEMA public TO stitch_migrate;
GRANT CREATE ON DATABASE stitch TO stitch_migrate;
SQL
unset APP_PASS MIG_PASS
