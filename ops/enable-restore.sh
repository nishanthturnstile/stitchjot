#!/bin/bash
set -euo pipefail
test "${ISOLATED_TARGET:-}" = "empty-rehearsal"
export PGPASSWORD=$(cat /run/secrets/postgres)
psql -X -q -1 -v ON_ERROR_STOP=1 -U postgres -h db -d stitch <<'SQL'
DO $$
BEGIN
 IF EXISTS(SELECT FROM "user") OR EXISTS(SELECT FROM workspace)
 OR EXISTS(SELECT FROM pg_stat_activity WHERE usename='stitch_app')
 OR NOT EXISTS(SELECT FROM foundation_version WHERE version=21 AND piece_integrity_ready() AND fitting_integrity_ready())
 THEN RAISE EXCEPTION 'Not an isolated empty schema'; END IF;
END $$;
ALTER ROLE stitch_app NOLOGIN;
ALTER ROLE stitch_restore LOGIN;
SQL
