# Backups

`backup.mjs` makes one encrypted copy of everything a restore needs: the database, the sign-in accounts and every
stored file (photos and PDF reports). `restore.mjs` puts a copy into an **empty, separate** Supabase project. It
refuses the live one.

## What protects the copies

- They are encrypted with [age](https://age-encryption.org) before they reach the backup folder. The machine that
  makes them has only the public key and can't open them. Keep the private key somewhere else, and keep two copies of
  it: without it no backup can be opened.
- Everything travels over HTTPS or a TLS database connection. Use `sslmode=require` in the database address.
- Backups older than `BACKUP_KEEP_DAYS` (30) are removed by the next good backup.
- Each run is recorded in `backup_runs`. The administrator page shows the last good one, and the daily job sends an
  email when it is more than 26 hours old, so a missed backup is noticed as well as a failed one.

## Deleted people stay deleted

An old backup still holds people who were deleted after it was made. Each run therefore also writes
`latest-ledger.tar.age`, the list of every deletion and the newest consent choices. A restore needs it and applies it
before anyone can use the copy. Always use the **newest** ledger, not the one from the same day as the backup.

## Make a backup

Needs Node, `age`, and PostgreSQL client tools of the same version as the database (17) or newer.

```sh
export BACKUP_DB_URL='…'                 # session pooler or direct address, with sslmode=require
export NEXT_PUBLIC_SUPABASE_URL='…' SUPABASE_SECRET_KEY='…'
export BACKUP_AGE_RECIPIENT='age1…'      # public key from: age-keygen -o backup-key.txt
export BACKUP_DIR='…'                    # folder for the encrypted copies
node scripts/backup/backup.mjs
```

## On a Mac, every night

`mac/install.sh <commit>` puts Node, age, the PostgreSQL client tools and these scripts in `~/AEVORO-Backups`. It checks
every tool against a fixed checksum, needs no administrator rights and asks for no password. Then the owner opens
**Set up backup.command** in that folder and types the two secrets, which go into the Mac's Keychain. It makes a first
copy, opens it again to check it, and turns on the schedule.

- A copy is due at 9 PM. The Mac checks every hour, so one that was asleep or off catches up when it is next used.
- `log.txt` has the result of each run. After 26 hours without a good copy the Mac shows a notification.
- `KEEP THIS KEY SAFE.txt` opens the copies. Keep it in two places away from the Mac and delete it there.
- **Test restore.command** puts the newest copy into an empty test project on Supabase (region us-east-2) and writes the
  checks to `restore-result.txt`. Delete the test project afterwards.
- To stop: `launchctl bootout gui/$(id -u)/com.aevoro.backup`, then delete `~/Library/LaunchAgents/com.aevoro.backup.plist`.

## Restore

1. Make a new, empty Supabase project.
2. Set `RESTORE_DB_URL`, `RESTORE_SUPABASE_URL`, `RESTORE_SECRET_KEY`, `LIVE_SUPABASE_URL` and `BACKUP_AGE_KEY_FILE`.
3. `node scripts/backup/restore.mjs aevoro-<time>.tar.age latest-ledger.tar.age`
4. Read the result. It checks the checksum of every part and file and the row count of every table, and it stops if a
   deleted account is present.
5. Not in a backup: sign-in sessions, the project's Auth settings (addresses, email settings, templates, whether sign-ups
   are open), the server functions and their secrets, and the `project_url` in the vault. Set them again before pointing the app at the new project.

## Test it

`tests/db/backup-restore.test.ts` makes a backup, deletes one customer, withdraws another's health consent, restores
the older backup into a second local stack and checks that neither comes back. It runs when `RESTORE_DB_URL`,
`RESTORE_SUPABASE_URL`, `RESTORE_SECRET_KEY` and `RESTORE_PUBLISHABLE_KEY` point to that stack. Repeat a restore test
with the real backups at least every three months.
