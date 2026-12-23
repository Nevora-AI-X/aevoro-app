// Opens a backup with the private key and compares every part and every file with its checksum. It restores nothing.
// Use: BACKUP_AGE_KEY_FILE=… node check.mjs <backup.tar.age>
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { need, open, sha256 } from "./common.mjs";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Use: node check.mjs <backup.tar.age>");
  const work = await mkdtemp(path.join(os.tmpdir(), "aevoro-backup-"));
  try {
    await open(file, need("BACKUP_AGE_KEY_FILE"), work);
    const manifest = JSON.parse(await readFile(path.join(work, "manifest.json"), "utf8"));
    const expected = [
      ...Object.entries(manifest.parts).map(([name, hash]) => [name, hash]),
      ...manifest.files.map((f) => [path.join("files", f.bucket, f.name), f.sha256]),
    ];
    for (const [name, hash] of expected) {
      if ((await sha256(path.join(work, name))) !== hash) throw new Error("A part of the copy does not match its checksum");
    }
    console.log(JSON.stringify({ ok: true, made_at: manifest.made_at, parts: Object.keys(manifest.parts).length, stored_files: manifest.files.length }));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Check failed: ${error.message}`);
  process.exit(1);
});
