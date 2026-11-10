#!/bin/sh
# The local tenant's database (contracts/cli.md "Nx targets"), run from the app folder by its db-* targets:
#   up          write any missing passwords for tenant local (secrets-init), then start PostgreSQL
#   install     bootstrap tenant local and apply every domain's migrations, from the build output
#   seed        add the sample expenses as the local user, through the writer login, unless that user has expenses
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

install() {
  # No password in the URL: the job reads it from SECRETS_DIR/admin
  ADMIN_DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/postgres" node "$MAIN" install
}

seed() {
  # psql runs in the container (the host needs none); the password comes from the mounted file, never this script
  docker compose exec -T postgres sh -c \
    'PGPASSWORD="$(cat /run/secrets/capstone/local/fin_writer)" psql -v ON_ERROR_STOP=1 -h 127.0.0.1 -U local_fin_writer -d local' \
    < dev/sample-expenses.sql
}

case "${1:-}" in
  up) up ;;
  install) install ;;
  seed) seed ;;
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
    echo "usage: sh dev/db.sh <up|install|seed|down|quickstart|recreate>" >&2
    exit 2
    ;;
esac
