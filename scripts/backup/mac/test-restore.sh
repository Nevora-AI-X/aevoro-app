#!/bin/bash
# Puts the newest copy into an EMPTY test project on Supabase and checks it. It refuses the live project.
# The two secrets of the test project are used once, in memory. They are not saved.
set -euo pipefail
home="$HOME/AEVORO-Backups"
export PATH="$home/tools/node/bin:$home/tools/age:$home/tools/postgres/bin:$PATH"
source "$home/settings"
key="$home/KEEP THIS KEY SAFE.txt"
[[ -f "$key" ]] || { echo "Put \"KEEP THIS KEY SAFE.txt\" back in the AEVORO-Backups folder first."; exit 1; }
live="$(sed -E 's|https://([a-z]{20})\..*|\1|' <<< "$NEXT_PUBLIC_SUPABASE_URL")"

echo "AEVORO restore test. The live app is not touched."
echo; echo "1 of 3: paste the address of the TEST project's page in Supabase, then press Return."
read -r address
ref="$(grep -oE '[a-z]{20}' <<< "$address" | head -1 || true)"
[[ -n "$ref" ]] || { echo "That address has no project in it. Open this file again."; exit 1; }
[[ "$ref" != "$live" ]] || { echo "That is the LIVE project. Stopped. Use the test project's address."; exit 1; }
echo; echo "2 of 3: paste the TEST project's database password, then press Return. Nothing appears. That is normal."
read -rs PGPASSWORD
echo; echo "3 of 3: paste the TEST project's secret key (it starts with sb_secret_), then press Return. Nothing appears."
read -rs RESTORE_SECRET_KEY
export PGPASSWORD RESTORE_SECRET_KEY

# A new project can be on either of the region's two addresses.
RESTORE_DB_URL=""
for host in aws-1-us-east-2 aws-0-us-east-2; do
  url="postgresql://postgres.$ref@$host.pooler.supabase.com:5432/postgres?sslmode=require"
  if psql -XAtq -d "$url" -c "select 1" >/dev/null 2>&1; then RESTORE_DB_URL="$url"; break; fi
done
[[ -n "$RESTORE_DB_URL" ]] || { echo; echo "The test project did not accept that password. Wait a minute, then open this file again."; exit 1; }
export RESTORE_DB_URL RESTORE_SUPABASE_URL="https://$ref.supabase.co" LIVE_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" BACKUP_AGE_KEY_FILE="$key"

echo; echo "Restoring. This can take a few minutes."
newest="$(ls -t "$home"/copies/aevoro-*.tar.age | head -1)"
if node "$home/program/restore.mjs" "$newest" "$home/copies/latest-ledger.tar.age" 2>&1 | tee "$home/restore-result.txt"; then
  echo; echo "Done. The copy was restored and checked. Tell Claude it is done."
else
  echo; echo "The restore stopped. Tell Claude. The live app is not affected."; exit 1
fi
