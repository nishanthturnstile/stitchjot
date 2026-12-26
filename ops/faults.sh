#!/bin/sh
# Separate empty cluster, no published ports. Never target the developer's data.
set -eu
export COMPOSE_PROJECT_NAME="sjfault-$(node -p 'crypto.randomUUID()')"
trap 'docker compose --profile ops down -v --remove-orphans' EXIT
docker compose build migrate app
docker compose up -d --wait db
if docker compose run --rm migrate sh -c 'echo "INVALID SQL;" >>drizzle/0000_foundation.sql; node src/server/migrate.ts'; then
  echo 'Broken migration unexpectedly succeeded'; exit 1
fi
docker compose run --rm migrate
sql() {
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d stitch -Atc "$1"
}
# Exercise two operators racing to set up an empty workspace.
docker compose run --rm owner &
first=$!
wins=0
if docker compose run --rm owner; then wins=$((wins+1)); fi
if wait "$first"; then wins=$((wins+1)); fi
test "$wins" -eq 1
test "$(sql 'select count(*) from owner')" = 1
# Simulate the exact gap between identity creation and the mapping transaction.
id=$(sql 'select id from "user"')
sql 'delete from owner; delete from workspace'
if docker compose run --rm owner; then exit 1; fi
if docker compose run --rm -e RESUME_ID=incorrect owner; then exit 1; fi
docker compose run --rm -e RESUME_ID="$id" owner
test "$(sql 'select count(*) from owner')" = 1
docker compose run -d --no-deps --name "$COMPOSE_PROJECT_NAME-api" app >/dev/null
probe() {
 docker exec "$COMPOSE_PROJECT_NAME-api" bun -e 'const r=await fetch("http://localhost:3000/health/ready");console.log(r.status)'
}
sleep 2
test "$(probe)" = 200
check_drift() {
 sql "$1"
 test "$(probe)" = 503
 if docker compose run --rm migrate; then exit 1; fi
 sql "$2"
 test "$(probe)" = 200
}
for column in quantity set_no; do
 check_drift "revoke update($column) on order_item from stitch_app" "grant update($column) on order_item to stitch_app"
done
check_drift 'revoke insert on price_allocation from stitch_app' 'grant insert on price_allocation to stitch_app'
check_drift 'grant truncate on price_line to stitch_app' 'revoke truncate on price_line from stitch_app'
check_drift 'grant update(id) on usual_rate to stitch_app' 'revoke update(id) on usual_rate from stitch_app'
# Views owned by stitch_migrate must use caller policies. Losing that setting
# can expose quotations even if all four underlying tables still force RLS.
for view in current_quote current_share; do
 check_drift "alter view $view reset (security_invoker)" "alter view $view set (security_invoker=true)"
done
check_drift 'alter table work_order disable trigger guard_priced_revision' 'alter table work_order enable trigger guard_priced_revision'
check_drift 'alter table order_item disable trigger guard_priced_identity' 'alter table order_item enable trigger guard_priced_identity'
check_drift 'alter table price_allocation disable trigger conserved_share' 'alter table price_allocation enable trigger conserved_share'
sql 'create or replace view foundation_version as select 10 as version'
test "$(probe)" = 503
if docker compose run --rm migrate; then exit 1; fi
docker rm -f "$COMPOSE_PROJECT_NAME-api"
echo 'Migration failure, bootstrap race, verified resume and incompatible schema checks passed'
