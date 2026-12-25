#!/bin/bash
# Disposable source and target with independent secrets, volumes and networks.
set -euo pipefail
umask 077
unset COMPOSE_FILE COMPOSE_PROFILES ARCHIVE_DIR RESTORE_SET BACKUP_RECIPIENT RESTORE_IDENTITY
export COMPOSE_PROJECT_NAME="sjrehearse-$(node -p 'crypto.randomUUID()')"
root=$(mktemp -d "$HOME/.sj-rehearse.XXXXXXXX")
source_project=$COMPOSE_PROJECT_NAME
target_project="$source_project-target"
cleanup() {
 for project in "$source_project" "$target_project"; do
   if test -f "$root/$project/compose.yaml"; then
     (cd "$root/$project" && docker compose -p "$project" --profile ops down -v) || echo 'Check disposable cleanup' >&2
   fi
 done
 rm -rf -- "$root"
}
trap cleanup EXIT
for project in "$source_project" "$target_project"; do
 mkdir "$root/$project"
 git ls-files -co --exclude-standard -z -- apps/web ops Dockerfile .dockerignore compose.yaml package.json pnpm-workspace.yaml pnpm-lock.yaml |
   tar --null -T - -cf - | (umask 022; tar xf - -C "$root/$project")
 (cd "$root/$project"; umask 022; node ops/secrets.mjs; node ops/ops-secrets.mjs)
done
cd "$root/$source_project"
sql() { docker compose exec -T db psql -X -U postgres -d stitch -Atq -v ON_ERROR_STOP=1 "$@"; }
job() { docker compose run --no-deps --rm -T "$@"; }
refuse() { if "$@"; then echo 'Expected a refusal' >&2; exit 1; fi; }
docker compose build migrate app backup
docker compose up -d --wait db
# Run precisely the first two journal entries inside this throwaway container.
job migrate node --input-type=module <<'JS'
import fs from "node:fs";
import pg from "pg";
import {connection} from "./src/server/config.ts";
import {migrate} from "drizzle-orm/node-postgres/migrator";
import {drizzle} from "drizzle-orm/node-postgres";
const path="drizzle/meta/_journal.json";
const journal=JSON.parse(fs.readFileSync(path));
journal.entries=journal.entries.slice(0,2);
fs.writeFileSync(path,JSON.stringify(journal));
const client=new pg.Client(connection("stitch_migrate"));
await client.connect();
try{await migrate(drizzle(client),{migrationsFolder:"drizzle"})}finally{await client.end()}
JS
test "$(sql -c 'select version from foundation_version')" = 2
job owner
sql <<'SQL'
UPDATE workspace SET studio='Test studio',tailor='Test owner',unit='cm',onboarded=true,version=2,saved=now();
INSERT INTO receipt SELECT workspace,actor,gen_random_uuid(),'synthetic','complete',2 FROM owner;
SET ROLE stitch_app;
INSERT INTO "user"(id,name,email) VALUES('second','Owner','second@example.test');
INSERT INTO account(id,account_id,user_id,provider_id,updated_at) VALUES('second','second','second','credential',now());
SQL
snapshot() {
 sql -c 'select md5(string_agg(w::text || o::text || u::text, $$;$$ order by w.id)) from workspace w join owner o on o.workspace=w.id join "user" u on u.id=o.actor'
}
before=$(sql -c "select md5(string_agg(id::text||coalesce(unit,'')||version::text,';' order by id)) from workspace")
job migrate
test "$before" = "$(sql -c "select md5(string_agg(id::text||coalesce(unit,'')||version::text,';' order by id)) from workspace")"
job provision-ops
job provision-ops checks-only
expected=$(snapshot)
sql <<'SQL'
INSERT INTO session(id,user_id,token,expires_at,updated_at) SELECT gen_random_uuid(),actor,gen_random_uuid(),now()+interval '1 day',now() FROM owner;
INSERT INTO recovery_code(workspace,actor,verifier,expires,used,revoked) SELECT workspace,actor,encode(sha256(gen_random_uuid()::text::bytea),'hex'),now()+interval '1 day',NULL,NULL FROM owner;
SQL
mkdir .secrets/archives
docker run --rm --entrypoint age-keygen "$source_project-backup" >"$root/key" 2>/dev/null
docker run --rm -i --entrypoint age-keygen "$source_project-backup" -y <"$root/key" >.secrets/ops/recipient
# A failed bootstrap (unmapped identity), missing policy, and restricted
# receipt visibility must never publish even an encrypted partial set.
sql -c "insert into public.\"user\"(id,name,email) values('orphan','Test','orphan@example.test')"
refuse job backup
sql -c "delete from public.\"user\" where id='orphan'; drop policy ops_read on receipt"
refuse job backup
sql -c 'create policy ops_read on receipt for select to stitch_backup,stitch_restore using(true); create policy fewer on receipt as restrictive for select to stitch_backup using(false)'
refuse job backup
sql -c 'drop policy fewer on receipt'
test -z "$(find .secrets/archives -mindepth 1 -print -quit)"
job backup
export RESTORE_SET=$(find "$PWD/.secrets/archives" -name 'studio-*' -type d)
test -s "$RESTORE_SET/studio.age"
test "$(sql -c 'select count(password) from account')" = 1
sql -c "select json_build_object('actor',actor,'workspace',workspace,'email','owner@example.test','approval',gen_random_uuid(),'independentlyVerified',true) from owner where actor<>'second'" >.secrets/request
node -e 'const r=JSON.parse(require("fs").readFileSync(".secrets/request"));r.workspace=crypto.randomUUID();console.log(JSON.stringify(r))' >.secrets/wrong
refuse node ops/assist.mjs .secrets/refused <.secrets/wrong
node ops/assist.mjs .secrets/handoff <.secrets/request
refuse node ops/assist.mjs .secrets/replay <.secrets/request
test "$(sql -c 'select count(password) from account')" = 0
test "$(sql -c "select count(*) from session where user_id='second'")" = 1
test "$(sql -c 'select count(*) from session')" = 1
test "$(sql -c 'select count(*) from recovery_code where revoked is not null')" = 1
test "$(sql -c "select has_table_privilege('stitch_assist','workspace','SELECT') or has_table_privilege('stitch_backup','account','SELECT')")" = f
export COMPOSE_PROJECT_NAME=$target_project
cd "$root/$target_project"
docker compose build migrate restore
docker compose up -d --wait db
job migrate
job provision-ops
job -e ISOLATED_TARGET=empty-rehearsal enable-restore
docker run --rm --entrypoint age-keygen "$target_project-restore" >"$root/wrong" 2>/dev/null
export RESTORE_IDENTITY="$root/key"
RESTORE_IDENTITY="$root/wrong" refuse job restore
cp -R "$RESTORE_SET" "$root/damaged"
printf x >>"$root/damaged/studio.age"
RESTORE_SET="$root/damaged" refuse job restore
(cd "$root/damaged"; shasum -a 256 studio.age counts.age > SHA256SUMS)
RESTORE_SET="$root/damaged" refuse job restore
test "$(sql -c 'select count(*) from owner')" = 0
cp -R "$RESTORE_SET" "$root/mismatch"
printf '0,0,0,0,0\n' | docker run --rm -i --entrypoint age "$source_project-backup" -r "$(cat "$root/$source_project/.secrets/ops/recipient")" > "$root/mismatch/counts.age"
(cd "$root/mismatch"; shasum -a 256 studio.age counts.age > SHA256SUMS)
RESTORE_SET="$root/mismatch" refuse job restore
test "$(sql -c 'select count(*) from owner')" = 0
# Hold the actual restore lock until both jobs are queued. Identical dumps
# could otherwise appear serialized merely because of duplicate primary keys.
sql <<'SQL' &
BEGIN;
SELECT pg_advisory_xact_lock(3004);
DO $$
BEGIN
 FOR i IN 1..200 LOOP
   IF (SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=3004 AND NOT granted)=2
   THEN RETURN; END IF;
   PERFORM pg_sleep(0.05);
 END LOOP;
 RAISE EXCEPTION 'Restore jobs did not both wait for the target lock';
END $$;
COMMIT;
SQL
barrier=$!
for attempt in {1..50}; do
 if test "$(sql -c "select count(*) from pg_locks where locktype='advisory' and objid=3004 and granted")" = 1; then break; fi
 sleep 0.05
done
job restore &
first=$!
wins=0
if job restore; then wins=$((wins+1)); fi
if wait "$first"; then wins=$((wins+1)); fi
wait "$barrier"
test "$wins" = 1
refuse job restore
test "$expected" = "$(snapshot)"
test "$(sql -c 'select count(*) from receipt')" = 1
test "$(sql -c 'select count(*) from account')" = 2
test "$(sql -c 'select (select count(password) from account)+(select count(*) from session)+(select count(*) from recovery_code)+(select count(*) from verification)')" = 0
test "$(sql <<'SQL'
BEGIN;
SELECT set_config('app.workspace',workspace::text,true) IS NOT NULL AS scoped FROM owner WHERE actor='second' \gset
SET LOCAL ROLE stitch_app;
SET LOCAL app.actor='second';
SELECT count(*)=1 AND bool_and(NOT onboarded AND unit IS NULL) FROM workspace;
ROLLBACK;
SQL
)" = t
echo 'R10–R13, R21–R22: upgrade, scoped assistance, backup integrity and concurrent restore checks passed'
