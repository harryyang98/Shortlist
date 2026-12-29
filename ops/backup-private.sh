#!/usr/bin/env bash
# Write a private dump set on an already encrypted volume outside the checkout.
set -euo pipefail
umask 077
target=${1:?Pass an absolute path to a NEW backup directory on encrypted storage}
db=${2:-shortlist}
[[ $target == /* && $db =~ ^[a-z0-9_]{1,30}$ ]] || exit 2
command -v sha256sum >/dev/null
exec_db() { docker compose exec -T db "$@"; }
query() { exec_db psql -X -v ON_ERROR_STOP=1 -U shortlist -d "$db" -Atc "$1"; }
[[ $(query "SELECT to_regclass('public.private_hub') IS NOT NULL") == t ]] || { echo 'Expected a private hub' >&2; exit 1; }
names=$(query "SELECT datname FROM pg_database WHERE starts_with(datname,'${db}_member_') ORDER BY datname")
[[ -n $names ]] || { echo 'No member databases' >&2; exit 1; }
mkdir -- "$target"
for name in "$db" $names; do
  [[ $name == "$db" || $name =~ ^${db}_member_[a-z0-9_]{1,20}$ ]] || exit 2
  exec_db pg_dump -U shortlist -Fc -d "$name" > "$target/$name.dump"
  exec_db pg_restore --list < "$target/$name.dump" >/dev/null
done
(cd "$target" && sha256sum -- *.dump > SHA256SUMS)
echo 'Database archives complete. Verify the separate key ring backup before release.'
