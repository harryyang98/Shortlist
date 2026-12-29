#!/usr/bin/env bash
# One host, one private state directory per stack. Never source configuration as shell code.
set -euo pipefail
umask 077
[[ $EUID != 0 ]] || { echo "Run as the installation owner" >&2; exit 2; }
root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
cd "$root"
action=${1:?init|up|stop|rotate|check|repo-init|backup|restore|status}
shift
[[ ${SHORTLIST_HOME:-} == /* ]] || { echo 'Set an absolute SHORTLIST_HOME' >&2; exit 2; }
home=$(realpath -m -- "$SHORTLIST_HOME")
[[ "$home" != "$root" && "$home" != "$root/"* && "$home" != / ]] || exit 2
config() { node ops/private-config.mjs "$1" "$home" "${@:2}"; }
if [[ $action == init || $action == restore ]]; then
  mkdir -m 700 -- "$home"
  mkdir "$home/keys"
fi
[[ -d $home && -O $home && $(stat -c %a "$home") == 700 ]] || { echo 'Expected private directory (0700)' >&2; exit 2; }
exec 9>"$home/lock"
flock -n 9 || { echo 'Another private operation is active' >&2; exit 1; }
export COMPOSE_FILE="$root/compose.install.yaml" COMPOSE_DISABLE_ENV_FILE=1
unset COMPOSE_ENV_FILES
stack() { docker compose "$@"; }
setup() {
  export SL_UID SL_GID SL_KEYS SL_PORT SL_ADMIN SL_PASSWORD SL_MEMBERS COMPOSE_PROJECT_NAME
  SL_UID=$(id -u)
  SL_GID=$(id -g)
  SL_KEYS="$home/keys"
  SL_PORT=$(<"$home/port")
  SL_ADMIN=$(<"$home/admin")
  SL_PASSWORD=$(<"$home/database")
  SL_MEMBERS=$(<"$home/members.json")
  COMPOSE_PROJECT_NAME=$(<"$home/project")
  [[ $COMPOSE_PROJECT_NAME =~ ^shortlist-[0-9a-f]{16}$ && $SL_PORT =~ ^[1-9][0-9]{3,4}$ && $SL_PORT -le 65535 ]]
  [[ $SL_ADMIN =~ ^[a-f0-9]{64}$ && $SL_PASSWORD =~ ^[a-f0-9]{64}$ ]]
  names=$(config list)
  databases=(shortlist)
  for id in $names; do databases+=("shortlist_member_$id"); done
}
health() {
  curl -fsS --retry 15 --retry-all-errors --retry-delay 1 --max-time 5 "http://127.0.0.1:$SL_PORT/health" >/dev/null
  node ops/check-private.mjs "http://127.0.0.1:$SL_PORT"
}
repository() {
  [[ ${RESTIC_REPOSITORY:-} =~ ^rclone:[a-zA-Z0-9_-]+:[a-zA-Z0-9_./-]+$ ]] || { echo 'Use a dedicated rclone remote and path' >&2; exit 2; }
  [[ ${RESTIC_PASSWORD_FILE:-} == /* && -s $RESTIC_PASSWORD_FILE && -O $RESTIC_PASSWORD_FILE && $(stat -c %a "$RESTIC_PASSWORD_FILE") == 600 ]] || { echo 'Need a separate owner-only restic password file' >&2; exit 2; }
  unset RESTIC_PASSWORD RESTIC_PASSWORD_COMMAND
  command -v rclone >/dev/null
  command -v restic >/dev/null
}
scratch=''
resume=0
cleanup() {
  if [[ $resume == 1 ]]; then stack start app || echo 'App restart failed!' >&2; fi
  if [[ -n $scratch && $scratch == "$home"/stage.???????? ]]; then rm -rf -- "$scratch"; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
if [[ $action == backup || $action == restore ]]; then
  repository
  scratch=$(mktemp -d "$home/stage.XXXXXXXX")
fi
if [[ $action == init || $action == restore ]]; then
  printf '%s\n' "${SHORTLIST_PORT:-5187}" > "$home/port"
  if [[ $action == restore ]]; then
    # A fresh stack gets fresh credentials. Restored workspaces retain deletion markers.
    [[ ${1:-latest} == latest || $1 =~ ^[0-9a-f]{8,64}$ ]] || exit 2
    restic restore "${1:-latest}" --tag shortlist-private --target "$scratch"
    (cd "$scratch" && sha256sum --check --strict CHECKSUMS)
    [[ -s $scratch/members && -s $scratch/release && -s $scratch/keys.tar ]]
    mapfile -t ids < "$scratch/members"
    config init "${ids[@]}"
    tar -xf "$scratch/keys.tar" -C "$home/keys" --no-same-owner
    compgen -G "$home/keys/key-*.xml" >/dev/null
  else
    config init "$@"
  fi
  setup
  if [[ $action == restore ]]; then node ops/verify-backup.mjs "$scratch/dumps" "${databases[@]}"; fi
  stack up -d --wait db
  # The runtime role owns its databases but cannot create roles or databases.
  stack exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres <<SQL
CREATE ROLE shortlist LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$SL_PASSWORD';
ALTER DATABASE shortlist OWNER TO shortlist;
SQL
  for id in $names; do stack exec -T db createdb -U postgres -O shortlist "shortlist_member_$id"; done
  if [[ $action == restore ]]; then
    for database in "${databases[@]}"; do
      stack exec -T db pg_restore -U shortlist --no-owner --no-privileges --exit-on-error --single-transaction -d "$database" < "$scratch/dumps/$database.dump"
    done
    echo 'Restored into a new stopped installation. Reconcile deletions before up.'
  fi
  touch "$home/initialized"
  echo 'Move each invite-ID file to a password manager, then remove the local copy.'
  exit 0
fi
[[ -f $home/initialized ]] || { echo 'Incomplete or missing installation' >&2; exit 1; }
setup
case $action in
  up) stack up -d --build --wait; health ;;
  stop) stack stop ;;
  check) health ;;
  rotate)
    config rotate "$@"
    setup
    stack up -d --no-deps --force-recreate app
    health ;;
  repo-init) repository; restic init ;;
  status)
    repository
    restic snapshots --tag shortlist-private --latest 1
    [[ -s $home/last-success && $(( $(date +%s) - $(<"$home/last-success") )) -lt 129600 ]] || { echo 'No successful backup in 36 hours' >&2; exit 1; } ;;
  backup)
    restic cat config >/dev/null
    health
    # Stop all writers only while taking the matching database and key snapshots.
    resume=1
    stack stop app
    bash ops/backup-private.sh "$scratch/dumps"
    node ops/verify-backup.mjs "$scratch/dumps" "${databases[@]}"
    (cd "$home/keys" && tar -cf "$scratch/keys.tar" key-*.xml)
    printf '%s\n' "$names" > "$scratch/members"
    docker inspect --format '{{.Image}}' "$(stack ps -aq app)" > "$scratch/release"
    [[ -s $scratch/release ]]
    stack start app
    resume=0
    health
    (
      cd "$scratch"
      sha256sum members release keys.tar dumps/SHA256SUMS > CHECKSUMS
      restic backup --tag shortlist-private .
    )
    restic check
    restic forget --tag shortlist-private --group-by tags --keep-within 29d --prune
    date +%s > "$home/last-success"
    ;;
  *) echo 'Unknown operation' >&2; exit 2 ;;
esac
