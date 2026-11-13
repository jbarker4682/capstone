#!/bin/sh
# The local tenant's database (contracts/cli.md "Nx targets"), run from the app folder by its db-* targets:
#   up          write any missing passwords for tenant local (secrets-init), then start PostgreSQL
#   install     bootstrap tenant local and apply every domain's migrations, from the build output
#   seed        add 60 sample expenses as the local user, through the writer login, unless that user has expenses
#   reset       soft-delete the local user's expenses, then add the 60 sample expenses again
#   down        stop PostgreSQL; the data volume stays
#   quickstart  up, install, seed: a ready local tenant; safe to run again
#   recreate    remove the data volume, then quickstart: a fresh local tenant, for example after the migrations
#               were regenerated before go-live; the local tenant's data is lost, the password files stay
set -eu

MAIN=../../../../dist/apps/platform/db-migrate/app/main.js
SECRETS_DIR=.local/secrets
TENANT=local
PORT=${CAPSTONE_DB_PORT:-5432}
CAPSTONE_UID=$(id -u)
CAPSTONE_GID=$(id -g)
export SECRETS_DIR TENANT CAPSTONE_UID CAPSTONE_GID

up() {
  node "$MAIN" secrets-init --tenant "$TENANT"
  docker compose up --detach --wait
}

# No password in the URL: the job reads each login's from SECRETS_DIR (seed and reset use the writer login's)
ADMIN_DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/postgres"
export ADMIN_DATABASE_URL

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
  reset) node "$MAIN" reset ;;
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
    echo "usage: sh dev/db.sh <up|install|seed|reset|down|quickstart|recreate>" >&2
    exit 2
    ;;
esac
