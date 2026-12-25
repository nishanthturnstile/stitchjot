#!/bin/sh
set -eu
# Unique project: only this script's own disposable volumes are removed.
export COMPOSE_PROJECT_NAME="sjcheck-$(node -p 'crypto.randomUUID()')"
trap 'docker compose --profile ops down -v' EXIT
docker compose up --build --exit-code-from migrate migrate
docker compose up -d --wait db
docker compose run --rm migrate &
first=$!
docker compose run --rm migrate
wait "$first"
docker compose run --rm --build integration
