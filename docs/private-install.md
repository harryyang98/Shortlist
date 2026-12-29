# Private installation and recovery

This opt-in setup runs on one trusted Linux host with Docker Compose v2, Bash, Node 24, curl, util-linux, GNU coreutils, tar, restic and rclone. Use a non-root Docker operator and encrypted disks for Docker, the home directory and caches. Keep the checkout, state and credentials out of sync folders. Docker administrators can read database credentials, documents and keys. Never publish Compose configuration, inspection output or shell traces.

The stack uses PostgreSQL 17 with one persistent volume, a hub and a database per member. The app role owns these databases without cluster administration rights. All members trust the same server. Only the web port binds to IPv4 loopback. Keep it local. No domain, cloud database, paid matching provider or public registration is required. GitHub Pages stays independent.

## First installation

Run from a trusted checkout. Choose permanent lowercase IDs of up to 20 letters, digits or underscores. Use a new directory under a private parent. The port is recorded at initialization.

```bash
export SHORTLIST_ROOT="$PWD" SHORTLIST_HOME="$HOME/shortlist-private"
export SHORTLIST_PORT=5187
bash ops/private.sh init owner
bash ops/private.sh up
bash ops/private.sh check
```

Open http://127.0.0.1:5187 and use the contents of `invite-owner` in the state directory. Save the key in a password manager and remove the invitation file. Each login key grants full access to that member. Only digests reach the app. To revoke a key, run `bash ops/private.sh rotate owner` with the stack running. It refuses to overwrite an invitation. If recreation fails, keep the app stopped until `up` succeeds with the new digest. Never reuse an ID for a different person.

For optional [local AI](../local-ai/README.md), the browser can connect to 127.0.0.1 on ports 11434 (Ollama), 5190 (Qwen) and 8080 (llama.cpp). Set `SHORTLIST_LLAMA_PORT` before `up` to replace the llama.cpp port. Keep this setting consistent during rotation. Use only trusted local model servers.

Use `bash ops/private.sh stop` for maintenance. Back up before changing versions, record the deployed Git revision separately and use `up` to rebuild. Do not remove database volumes. An incomplete init or recovery requires investigation and a new destination for a retry.

## Optional daily off-site backup

Choose an independent storage account with sufficient space. Existing free storage may suffice. Check quota and transfer charges first. Configure a dedicated remote with `rclone config` under the same Linux user. Restrict access to one repository and enable provider-side version history if possible. An attacker with write access could delete backups. Store the repository password and recovery access to the storage account separately from the host.

```bash
umask 077
mkdir -p "$HOME/.config/shortlist" "$HOME/.config/systemd/user"
export RESTIC_PASSWORD_FILE="$HOME/.config/shortlist/restic-password"
( set -C; openssl rand -hex 32 > "$RESTIC_PASSWORD_FILE" )
export RESTIC_REPOSITORY=rclone:offsite:shortlist-private
bash ops/private.sh repo-init
bash ops/private.sh backup
bash ops/private.sh status
```

Use `repo-init` only for a new repository. Test a restore before scheduling. A backup briefly stops the app to capture consistent database archives and document keys. The app restarts before upload. Plaintext staging stays on the encrypted host disk. Inspect leftover stage directories after a crash. Restic encrypts the combined snapshot, checks repository metadata and prunes snapshots outside a 29-day window relative to the newest tagged backup. Storage history may retain older data. Login keys and database passwords are excluded. Anyone with repository access and the backup password can recover private documents.

To opt in later, create `~/.config/shortlist/backup.env` with mode 0600. Use literal absolute paths and the same remote as above. Ensure Node, Docker, restic and rclone are on the user service PATH.

```ini
SHORTLIST_ROOT=/home/operator/Shortlist
SHORTLIST_HOME=/home/operator/shortlist-private
RESTIC_PASSWORD_FILE=/home/operator/.config/shortlist/restic-password
RESTIC_REPOSITORY=rclone:offsite:shortlist-private
```

```bash
install -m 644 ops/shortlist-backup.{service,timer} "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now shortlist-backup.timer
systemctl --user list-timers shortlist-backup.timer
```

The timer runs around 03:00 local time and catches up missed runs when the user manager starts. Unattended operation requires a running user manager and Docker. Review `journalctl --user -u shortlist-backup.service` and run `bash ops/private.sh status` daily with the exported settings. A missing or stale local success marker fails after 36 hours. Check the listed remote snapshot too. Disable with `systemctl --user disable --now shortlist-backup.timer`.

## Isolated recovery

Use a trusted repository and the recorded application revision on a clean host. Restore the rclone configuration and export the same repository and password file settings. Never run repo-init during recovery. Use a new state path and a free port. Leave the original installation untouched.

```bash
export SHORTLIST_HOME="$HOME/shortlist-recovery" SHORTLIST_PORT=5188
bash ops/private.sh restore latest
```

An explicit snapshot ID also works. The tool verifies checksums and the database inventory, restores the key ring and imports every database into a new volume. Only PostgreSQL starts. Reconcile deletions since the snapshot before granting access. Keep new invitations private. Run `bash ops/private.sh up` and `bash ops/private.sh check`, verify known applications and readable documents with fresh credentials, and verify old credentials fail. Stop the drill stack and securely retire its data after review. Never schedule the drill against the source repository.

Repeat quarterly and after upgrades. Record snapshot ID, elapsed time and missing changes. Daily snapshots can lose a day of edits, longer after failures. CI uses synthetic data, a local rclone backend and a second PostgreSQL cluster. It does not verify provider availability, quota or host scheduling.
