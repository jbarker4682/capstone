#!/bin/sh
# The local tenant's database (contracts/cli.md "Nx targets"), run from the app folder by its db-* targets:
#   up          start PostgreSQL with the admin password from the environment
#   install     bootstrap tenant local and apply every domain's migrations, from the build output
#   seed        add each persona's sample expenses (src/personas.ts), through the writer login, for every persona with
#               no live sample rows; one line per persona
#   reset       per persona, in one transaction: soft-delete every live expense the persona owns, then add its sample
#               expenses again; the demo personas by default, one persona with `reset --persona <login>` (for example
#               `pnpm nx run platform-db-migrate-app:db-reset -- --persona avery.collins`)
#   down        stop PostgreSQL; the data volume stays
#   quickstart  up, install, seed: a ready local tenant; safe to run again
#   recreate    remove the data volume, then quickstart: a fresh local tenant, for example after the migrations
#               were regenerated before go-live; the local tenant's data is lost
#
# Every password comes from the environment, never from a file (ADR 0089): the developer runs these targets under
# `bws run` with the local Bitwarden project's token (CAPSTONE_LOCAL_BWS_TOKEN), which sets POSTGRES_ADMIN_PASSWORD
# and each LOCAL_*_PASSWORD the job's secret-name settings default to. Agents never run them (AGENTS.md section 2).
set -eu

MAIN=../../../../dist/apps/platform/db-migrate/app/main.js
TENANT=local
PORT=${CAPSTONE_DB_PORT:-5432}
export TENANT

up() {
  : "${POSTGRES_ADMIN_PASSWORD:?is not set; run the db-* targets under bws run (apps/platform/db-migrate/app/README.md)}"
  docker compose up --detach --wait
}

# No password in either URL: the job reads each login's through the env secret source. install reads the admin's;
# seed and reset read the base with no login and put the writer's in it (ADR 0098)
ADMIN_DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/postgres"
DATABASE_URL="postgres://127.0.0.1:$PORT/$TENANT"
export ADMIN_DATABASE_URL DATABASE_URL

install() {
  node "$MAIN" install
}

seed() {
  node "$MAIN" seed
}

case "${1:-}" in
  up) up ;;
  install) install ;;
  seed) seed ;;
  reset) shift; node "$MAIN" reset "$@" ;;
  down) docker compose down ;;
  quickstart)
    up
    install
    seed
    ;;
  recreate)
    # --volumes removes the data volume (capstone-db), so the next install starts from an empty server
    docker compose down --volumes
    up
    install
    seed
    ;;
  *)
    echo "usage: sh dev/db.sh <up|install|seed|reset [--persona <login>]|down|quickstart|recreate>" >&2
    exit 2
    ;;
esac
