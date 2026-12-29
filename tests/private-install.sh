#!/usr/bin/env bash
# Disposable GitHub-hosted runner only. All rclone operations use a local filesystem.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
systemd-analyze verify ops/shortlist-backup.service ops/shortlist-backup.timer
umask 077
tmp=$(mktemp -d "$RUNNER_TEMP/shortlist.XXXXXXXX")
export RCLONE_CONFIG="$tmp/rclone.conf" RESTIC_PASSWORD_FILE="$tmp/pass"
printf '[drill]\ntype = local\n' > "$RCLONE_CONFIG"
export RESTIC_REPOSITORY="rclone:drill:$tmp/remote"
openssl rand -hex 32 > "$RESTIC_PASSWORD_FILE"
export SHORTLIST_HOME="$tmp/source" SHORTLIST_PORT=15281
install_cmd() { bash ops/private.sh "$@"; }
reject() { if install_cmd "$@"; then echo "Unexpected success for $1"; exit 1; fi; }
install_cmd init alpha beta
reject init alpha
install_cmd up
node tests/private-probe.mjs seed
mv "$SHORTLIST_HOME/invite-alpha" "$tmp/retired"
install_cmd rotate alpha
node tests/private-probe.mjs verify "$tmp/retired"
install_cmd repo-init
reject status
install_cmd backup
install_cmd status
install_cmd stop
reject restore
export SHORTLIST_HOME="$tmp/failed"
openssl rand -hex 32 > "$tmp/wrong"
RESTIC_PASSWORD_FILE="$tmp/wrong" reject restore
[[ ! -e "$SHORTLIST_HOME/initialized" ]]
export SHORTLIST_HOME="$tmp/recovery" SHORTLIST_PORT=15282
install_cmd restore
install_cmd up
node tests/private-probe.mjs verify "$tmp/source/invite-alpha"
install_cmd stop
echo 'Recovered both accounts in a fresh PostgreSQL cluster.'
