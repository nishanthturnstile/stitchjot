#!/bin/bash
set -euo pipefail
export PGPASSWORD=$(cat /run/secrets/postgres)
if [[ ${1:-} == checks-only ]]; then
  exec psql -X -q -1 -v ON_ERROR_STOP=1 -U postgres -h db -d stitch -f /archive-checks.sql
fi
export ASSIST=$(cat /run/secrets/stitch_assist)
export BACKUP=$(cat /run/secrets/stitch_backup)
export RESTORE=$(cat /run/secrets/stitch_restore)
psql -X -q -1 -v ON_ERROR_STOP=1 -U postgres -h db -d stitch <<'SQL'
\getenv assist ASSIST
\getenv backup BACKUP
\getenv restore RESTORE
SET LOCAL log_statement='none';
SET LOCAL log_min_error_statement='panic';
CREATE ROLE stitch_assist LOGIN PASSWORD :'assist';
CREATE ROLE stitch_backup LOGIN PASSWORD :'backup';
CREATE ROLE stitch_restore NOLOGIN PASSWORD :'restore';
GRANT EXECUTE ON FUNCTION public.assist(text,uuid,text,uuid,text) TO stitch_assist;
GRANT SELECT ON "user",workspace,owner,receipt,operator_audit,foundation_version TO stitch_backup;
GRANT SELECT,INSERT ON "user",workspace,owner,receipt,operator_audit TO stitch_restore;
GRANT SELECT ON foundation_version TO stitch_restore;
GRANT INSERT(id,account_id,provider_id,user_id,updated_at) ON account TO stitch_restore;
CREATE POLICY ops_read ON workspace FOR SELECT TO stitch_backup,stitch_restore USING(true);
CREATE POLICY ops_read ON owner FOR SELECT TO stitch_backup,stitch_restore USING(true);
CREATE POLICY ops_read ON receipt FOR SELECT TO stitch_backup,stitch_restore USING(true);
CREATE POLICY ops_read ON operator_audit FOR SELECT TO stitch_backup,stitch_restore USING(true);
CREATE POLICY ops_load ON workspace FOR INSERT TO stitch_restore WITH CHECK(true);
CREATE POLICY ops_load ON owner FOR INSERT TO stitch_restore WITH CHECK(true);
CREATE POLICY ops_load ON receipt FOR INSERT TO stitch_restore WITH CHECK(true);
CREATE POLICY ops_load ON operator_audit FOR INSERT TO stitch_restore WITH CHECK(true);
\i /archive-checks.sql
SQL
