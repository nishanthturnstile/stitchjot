#!/bin/bash
set -euo pipefail
umask 077
export PGHOST=db PGDATABASE=stitch PGCONNECT_TIMEOUT=5
trap 'echo "Archive job failed; do not use the result." >&2' ERR
case "$1" in
 backup)
  export PGUSER=stitch_backup
  export PGPASSWORD=$(cat /run/secrets/stitch_backup)
  cd /archives
  work=$(mktemp -d .partial-XXXXXXXX)
  trap 'rm -rf -- "$work"' EXIT
  # Keep the exporting transaction open until pg_dump has finished.
  export work
  psql -XqAt -v ON_ERROR_STOP=1 <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
DO $$
BEGIN
 IF (SELECT count(*) FROM pg_policies
     WHERE schemaname='public' AND tablename IN ('workspace','owner','receipt','operator_audit')
       AND policyname='ops_read' AND cmd='SELECT' AND permissive='PERMISSIVE'
       AND current_user=ANY(roles) AND qual='true')<>4
 OR EXISTS (SELECT FROM pg_policies WHERE schemaname='public'
       AND tablename IN ('user','workspace','owner','receipt','operator_audit')
       AND cmd IN ('ALL','SELECT') AND permissive='RESTRICTIVE')
 OR public.archive_counts()<>public.visible_archive_counts()
 THEN RAISE EXCEPTION 'Backup visibility or counts differ'; END IF;
END $$;
SELECT pg_export_snapshot() AS snapshot,public.archive_counts() AS counts \gset
\setenv snapshot :snapshot
\! bash /archive.sh stream
\if :SHELL_ERROR
  DO $$ BEGIN RAISE EXCEPTION 'Dump failed'; END $$;
\endif
\setenv counts :counts
\! printf '%s\n' "$counts" | age -R /run/secrets/recipient > "$work/counts.age"
\if :SHELL_ERROR
  DO $$ BEGIN RAISE EXCEPTION 'Count encryption failed'; END $$;
\endif
COMMIT;
SQL
  test -s "$work/counts.age"
  test -s "$work/studio.age"
  (cd "$work"; sha256sum studio.age counts.age > SHA256SUMS)
  name="studio-$(date -u +%Y%m%dT%H%M%SZ)-${work#.partial-}"
  mv -T "$work" "$name"
  echo "Encrypted archive: $name"
  ;;
 stream)
  pg_dump -Fc --snapshot="$snapshot" --strict-names --data-only --enable-row-security --inserts --no-owner --no-privileges \
    -t public.user -t public.workspace -t public.owner -t public.receipt -t public.operator_audit |
    age -R /run/secrets/recipient > "$work/studio.age"
  ;;
 restore)
  export PGUSER=stitch_restore
  export PGPASSWORD=$(cat /run/secrets/stitch_restore)
  cd /archive
  actual=$(sha256sum studio.age counts.age)
  test "$actual" = "$(cat SHA256SUMS)"
  decrypt() { age -d -i /run/secrets/identity "$1"; }
  counts=$(decrypt counts.age)
  [[ $counts =~ ^[0-9]+(,[0-9]+){4}$ ]]
  export EXPECTED_COUNTS="$counts"
  decrypt studio.age >/dev/null
  # The lock, empty check, load and validation share one connection. A
  # waiter sees the previous commit in its next READ COMMITTED statement.
  {
    cat <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SELECT pg_advisory_xact_lock(3004);
DO $$
BEGIN
 IF public.archive_counts()<>'0,0,0,0,0'
    OR EXISTS(SELECT FROM pg_roles WHERE rolname='stitch_app' AND rolcanlogin)
 THEN RAISE EXCEPTION 'Target must be isolated and empty'; END IF;
END $$;
SQL
    decrypt studio.age | pg_restore --data-only --enable-row-security --no-owner --no-privileges -f - || exit 1
    cat <<'SQL'
SET LOCAL search_path=pg_catalog,public;
\getenv expected EXPECTED_COUNTS
SELECT set_config('app.archive_counts', :'expected', true);
INSERT INTO account(id,account_id,provider_id,user_id,updated_at)
  SELECT gen_random_uuid()::text,actor,'credential',actor,now() FROM owner;
DO $$
BEGIN
 IF public.archive_counts()<>current_setting('app.archive_counts')
 OR public.visible_archive_counts()<>current_setting('app.archive_counts')
 THEN RAISE EXCEPTION 'Restore counts differ'; END IF;
END $$;
COMMIT;
SQL
  } | psql -X -q -v ON_ERROR_STOP=1 >/dev/null 2>/dev/null
  echo 'Restored with access disabled. Validate before reopening.'
  ;;
 *) exit 2;;
esac
