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
for column in quantity set_no; do
 sql "revoke update($column) on order_item from stitch_app"
 test "$(probe)" = 503
 if docker compose run --rm migrate; then exit 1; fi
 sql "grant update($column) on order_item to stitch_app"
 test "$(probe)" = 200
done
sql 'create or replace view foundation_version as select 9 as version'
test "$(probe)" = 503
if docker compose run --rm migrate; then exit 1; fi
docker rm -f "$COMPOSE_PROJECT_NAME-api"
echo 'Migration failure, bootstrap race, verified resume and incompatible schema checks passed'
