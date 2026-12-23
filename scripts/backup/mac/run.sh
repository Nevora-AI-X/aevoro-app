#!/bin/bash
# Makes the nightly backup. macOS starts it every hour and at sign-in; it does nothing when the copy due since the last
# 9 PM is already made. A Mac that slept through the night therefore catches up when it wakes.
# "now" as the first word makes a copy whatever the time.
set -uo pipefail
home="$HOME/AEVORO-Backups"
store="$home/copies"
source "$home/settings"
export PATH="$home/tools/node/bin:$home/tools/age:$home/tools/postgres/bin:/usr/bin:/bin:/usr/sbin:/sbin"

due="$(date -v21H -v0M -v0S +%s)"
now="$(date +%s)"
(( due <= now )) || due="$(date -v-1d -v21H -v0M -v0S +%s)"
newest="$(find "$store" -name 'aevoro-*.tar.age' -exec stat -f %m {} + | sort -n | tail -1)"
[[ "${1:-}" == "now" ]] || (( ${newest:-0} < due )) || exit 0

# One run at a time. A lock left by a Mac that lost power is ignored after three hours.
lock="$home/running"
find "$lock" -maxdepth 0 -mmin +180 -exec rmdir {} \; 2>/dev/null
mkdir "$lock" 2>/dev/null || { echo "A backup is already running."; exit 0; }
trap 'rmdir "$lock"' EXIT
# Unencrypted working files of a run that was cut off.
find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'aevoro-backup-*' -type d -exec rm -rf {} + 2>/dev/null

secret() { security find-generic-password -a aevoro -s "$1" -w; }
PGPASSWORD="$(secret aevoro-backup-database)" && SUPABASE_SECRET_KEY="$(secret aevoro-backup-supabase)" || {
  echo "$(date) The passwords could not be read from the Keychain."; exit 1; }
export PGPASSWORD SUPABASE_SECRET_KEY NEXT_PUBLIC_SUPABASE_URL BACKUP_DB_URL BACKUP_AGE_RECIPIENT
# Without this, macOS adds its own hidden files to the copy.
export COPYFILE_DISABLE=1 BACKUP_DIR="$store" BACKUP_KEEP_DAYS=30

date
if caffeinate -i node "$home/program/backup.mjs"; then exit 0; fi
if (( now - ${newest:-0} > 26 * 3600 )); then
  osascript -e 'display notification "The AEVORO backup is not working. Ask Claude to check it." with title "AEVORO backup"'
fi
exit 1
