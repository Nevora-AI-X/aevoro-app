#!/bin/bash
# Asks for the two secrets, makes the key that opens the copies, makes a first backup and turns on the schedule.
# The secrets go straight into this Mac's Keychain. They are never shown, written to a file or sent anywhere else.
set -euo pipefail
home="$HOME/AEVORO-Backups"
export PATH="$home/tools/node/bin:$home/tools/age:$home/tools/postgres/bin:$PATH"
ref=emapepscsgycmvoicatf
pooler=aws-1-us-east-2.pooler.supabase.com
key="$home/KEEP THIS KEY SAFE.txt"

echo "AEVORO backup set-up. Nothing appears while you type or paste a password. That is normal."
if [[ ! -f "$home/settings" ]]; then
  ( umask 077; age-keygen -o "$key" 2>/dev/null )
  ( umask 077; cat > "$home/settings" <<END
NEXT_PUBLIC_SUPABASE_URL="https://$ref.supabase.co"
BACKUP_DB_URL="postgresql://postgres.$ref@$pooler:5432/postgres?sslmode=require"
BACKUP_AGE_RECIPIENT="$(age-keygen -y "$key")"
END
  )
fi

echo; echo "1 of 2: paste the new DATABASE password, press Return, then paste it once more."
security add-generic-password -U -a aevoro -s aevoro-backup-database -w
echo; echo "2 of 2: paste the Supabase SECRET KEY (it starts with sb_secret_), press Return, then paste it once more."
security add-generic-password -U -a aevoro -s aevoro-backup-supabase -w

echo; echo "Making the first backup. This can take a few minutes."
if ! /bin/bash "$home/program/mac/run.sh" now; then
  echo; echo "The backup did not work, so the schedule is not on. Open this file again to re-enter the passwords."; exit 1
fi
if [[ -f "$key" ]]; then
  newest="$(ls -t "$home"/copies/aevoro-*.tar.age | head -1)"
  BACKUP_AGE_KEY_FILE="$key" node "$home/program/check.mjs" "$newest" || { echo "The copy could not be opened again. The schedule is not on."; exit 1; }
fi

agent="$HOME/Library/LaunchAgents/com.aevoro.backup.plist"
mkdir -p "$HOME/Library/LaunchAgents"
sed "s|__HOME__|$HOME|g" "$home/program/mac/schedule.plist" > "$agent"
launchctl bootout "gui/$(id -u)/com.aevoro.backup" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$agent"

echo; echo "Done. A new copy is made every night after 9 PM, or when the Mac next wakes."
if [[ -f "$key" ]]; then
  echo "Last step: the file \"KEEP THIS KEY SAFE.txt\" is the only thing that can open the copies."
  echo "Save it in two places away from this Mac, for example your password manager and a USB stick, then delete it here."
  open -R "$key"
fi
