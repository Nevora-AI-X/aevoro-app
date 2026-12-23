#!/bin/bash
# Puts the backup program and its three free tools in ~/AEVORO-Backups. It asks for no password, needs no
# administrator rights, changes nothing outside that folder and starts nothing. "Set up backup.command" does the rest.
# Use: bash install.sh <commit of nevora-ai-x/aevoro-app>
set -euo pipefail
commit="${1:?Give the full commit id to install}"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "That is not a full commit id."; exit 1; }
[[ "$(uname -s)-$(uname -m)" == "Darwin-arm64" ]] || { echo "This installer is for Macs with an Apple chip."; exit 1; }

home="$HOME/AEVORO-Backups"
mkdir -p "$home"/{program/mac,tools,copies}
chmod 700 "$home" "$home/copies"
tmp="$(mktemp -d)"
mounted=""
finish() { [[ -z "$mounted" ]] || hdiutil detach -quiet "$mounted" || true; rm -rf "$tmp"; }
trap finish EXIT

# Each download must match the checksum below, or nothing is installed.
get() {
  curl -fsSL --retry 3 -o "$tmp/$1" "$2"
  echo "$3  $tmp/$1" | shasum -a 256 -c - >/dev/null || { echo "$1 is not the expected file. Stopped."; exit 1; }
}
get node.tar.gz https://nodejs.org/dist/v24.24.0/node-v24.24.0-darwin-arm64.tar.gz \
  a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
get age.tar.gz https://github.com/FiloSottile/age/releases/download/v1.3.2/age-v1.3.2-darwin-arm64.tar.gz \
  e2020b073c44f692685a24d6abc378817eb81ffaaf49fd0531ef8565f767f2f5
get postgres.dmg https://github.com/PostgresApp/PostgresApp/releases/download/v2.9.7/Postgres-2.9.7-17.dmg \
  e1f45cf63f2dfc4120e9ef3caae7ffe70dade56d54b9f0e00235dce347f847c9

rm -rf "$home/tools" && mkdir -p "$home/tools"/{node,age,postgres/bin,postgres/lib}
tar -xzf "$tmp/node.tar.gz" -C "$home/tools/node" --strip-components 1
tar -xzf "$tmp/age.tar.gz" -C "$home/tools/age" --strip-components 1
mounted="$tmp/disk"
mkdir "$mounted"
hdiutil attach -quiet -readonly -nobrowse -mountpoint "$mounted" "$tmp/postgres.dmg"
codesign --verify --strict "$mounted/Postgres.app"
from="$mounted/Postgres.app/Contents/Versions/17"
# Only the programs that copy and read a database, not the database server.
cp "$from/bin/pg_dump" "$from/bin/pg_restore" "$from/bin/psql" "$home/tools/postgres/bin/"
cp -R "$from"/lib/*.dylib "$home/tools/postgres/lib/"

raw="https://raw.githubusercontent.com/nevora-ai-x/aevoro-app/$commit/scripts/backup"
for file in backup.mjs check.mjs restore.mjs common.mjs mac/run.sh mac/setup.sh mac/test-restore.sh mac/schedule.plist; do
  curl -fsSL --retry 3 -o "$home/program/$file" "$raw/$file"
done
for file in package.json package-lock.json; do
  curl -fsSL --retry 3 -o "$home/program/$file" "$raw/mac/$file"
done
export PATH="$home/tools/node/bin:$home/tools/age:$home/tools/postgres/bin:$PATH"
(cd "$home/program" && npm ci --ignore-scripts --no-audit --no-fund --silent)

printf '#!/bin/bash\nexec /bin/bash "$HOME/AEVORO-Backups/program/mac/setup.sh"\n' > "$home/Set up backup.command"
printf '#!/bin/bash\nexec /bin/bash "$HOME/AEVORO-Backups/program/mac/test-restore.sh"\n' > "$home/Test restore.command"
chmod 700 "$home/Set up backup.command" "$home/Test restore.command"
node --version && age --version && pg_dump --version && psql --version
echo "Installed in $home. Next: open \"Set up backup.command\" in that folder."
