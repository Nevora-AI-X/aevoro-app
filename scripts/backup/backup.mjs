// Makes one encrypted copy of the database, the sign-in accounts and every stored file.
// The machine that runs it holds only the public half of the key, so it can't open old backups.
import { createWriteStream } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createClient } from "@supabase/supabase-js";
import { clean, command, COUNT_TABLES, each, need, pg, sha256, sql } from "./common.mjs";

// What must survive a restore even when the backup is older: deletions, withdrawals and ended sharing.
const LEDGER = `
  select json_build_object(
    'made_at', now(),
    'accounts', (select coalesce(json_agg(json_build_object('id', requested_by, 'code', customer_code, 'at', executed_at)), '[]')
                 from public.deletion_requests where status = 'executed' and scope = 'account'),
    'items', (select coalesce(json_agg(json_build_object('scope', scope, 'id', target_id, 'at', executed_at)), '[]')
              from public.deletion_requests where status = 'executed' and scope <> 'account'),
    'customers', (select coalesce(json_agg(json_build_object('id', id, 'status', status, 'clinic_id', clinic_id,
                  'shared', shared_categories, 'linked_at', clinic_linked_at)), '[]') from public.customers),
    'consents', (select coalesce(json_agg(json_build_object('customer', customer_id, 'type', consent_type, 'granted', granted,
                 'version', notice_version, 'at', created_at)), '[]') from public.current_consents),
    'newsletter_stops', (select coalesce(json_agg(json_build_object('email', email, 'at', stopped_at)), '[]')
                         from public.newsletter_subscribers where stopped_at is not null)
  )`;

// Sign-in sessions and one-time links are left out: they are short-lived, and copying them would copy access.
const AUTH_TABLES = ["auth.users", "auth.identities", "auth.mfa_factors"];

// Kept outside the public schema, so the dump doesn't have them.
const SETTINGS = `
  select json_build_object(
    'buckets', (select coalesce(json_agg(json_build_object('id', id, 'public', public, 'limit', file_size_limit, 'types', allowed_mime_types)), '[]') from storage.buckets),
    'jobs', (select coalesce(json_agg(json_build_object('name', jobname, 'schedule', schedule, 'command', command)), '[]') from cron.job where active and jobname is not null)
  )`;

async function dump(url, args, file) {
  const [cmd, all] = pg("pg_dump", ["-d", url, "--no-owner", ...args]);
  const child = spawn(cmd, all, { stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`pg_dump stopped with code ${code}: ${clean(err)}`))));
  });
  await Promise.all([pipeline(child.stdout, createWriteStream(file, { mode: 0o600 })), done]);
}

async function seal(folder, recipient, target) {
  const partial = `${target}.partial`;
  const tar = spawn("tar", ["-C", folder, "-cf", "-", "."], { stdio: ["ignore", "pipe", "inherit"] });
  const age = spawn("age", ["-r", recipient, "-o", partial], { stdio: ["pipe", "ignore", "inherit"] });
  const ended = (child, name) => new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${name} stopped with code ${code}`))));
  });
  await Promise.all([pipeline(tar.stdout, age.stdin), ended(tar, "tar"), ended(age, "age")]);
  await chmod(partial, 0o600);
  await rename(partial, target);
}

async function main() {
  const url = need("BACKUP_DB_URL");
  const recipient = need("BACKUP_AGE_RECIPIENT");
  const dir = need("BACKUP_DIR");
  const keepDays = Number(process.env.BACKUP_KEEP_DAYS ?? 30);
  if (!(keepDays >= 1)) throw new Error("BACKUP_KEEP_DAYS must be a number of days");
  const api = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
  const started = new Date();
  const work = await mkdtemp(path.join(os.tmpdir(), "aevoro-backup-"));
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(path.join(work, "ledger.json"), await sql(url, LEDGER), { mode: 0o600 });
    const counts = JSON.parse(await sql(url, COUNT_TABLES));
    const settings = JSON.parse(await sql(url, SETTINGS));
    await dump(url, ["-Fc", "-n", "public"], path.join(work, "public.dump"));
    await dump(url, ["--data-only", ...AUTH_TABLES.flatMap((t) => ["-t", t])], path.join(work, "auth.sql"));

    const objects = JSON.parse(await sql(url, "select coalesce(json_agg(json_build_object('bucket', bucket_id, 'name', name)), '[]') from storage.objects"));
    const files = [];
    await each(objects, 8, async ({ bucket, name }) => {
      const { data, error } = await api.storage.from(bucket).download(name);
      if (error) {
        // Deleted between listing and copying: then it must not be in the backup.
        const { data: still } = await api.storage.from(bucket).exists(name);
        if (still) throw new Error(`A file could not be copied from ${bucket}`);
        return;
      }
      const file = path.join(work, "files", bucket, name);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(await data.arrayBuffer()), { mode: 0o600 });
      files.push({ bucket, name, type: data.type, sha256: await sha256(file) });
    });
    const parts = Object.fromEntries(await Promise.all(["public.dump", "auth.sql", "ledger.json"].map(async (f) => [f, await sha256(path.join(work, f))])));
    await writeFile(path.join(work, "manifest.json"), JSON.stringify({ format: 1, made_at: started.toISOString(), settings, counts, parts, files }), { mode: 0o600 });

    const stamp = started.toISOString().replace(/[:.]/g, "-");
    const target = path.join(dir, `aevoro-${stamp}.tar.age`);
    await seal(work, recipient, target);
    // The newest ledger also stands alone, so an older backup can be restored with today's deletions.
    const ledgerOnly = path.join(work, "only");
    await mkdir(ledgerOnly);
    await command("cp", [path.join(work, "ledger.json"), ledgerOnly]);
    await seal(ledgerOnly, recipient, path.join(dir, "latest-ledger.tar.age"));

    let removed = 0;
    for (const name of await readdir(dir)) {
      const at = name.match(/^aevoro-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z\.tar\.age$/);
      if (at && Date.parse(`${at[1]}T${at[2]}:${at[3]}:${at[4]}.${at[5]}Z`) < started.getTime() - keepDays * 86400e3) {
        await rm(path.join(dir, name));
        removed++;
      }
    }
    const { size } = await stat(target);
    const summary = { ok: true, file: path.basename(target), bytes: size, stored_files: files.length, rows: Object.values(counts).reduce((a, b) => a + b, 0), old_backups_removed: removed };
    const { error } = await api.from("backup_runs").insert({ started_at: started.toISOString(), ok: true, bytes: size, stored_files: files.length, detail: `${removed} expired backups removed` });
    if (error) throw new Error(`The backup was made, but its result could not be recorded: ${error.message}`);
    console.log(JSON.stringify(summary));
  } catch (error) {
    const reason = clean(error instanceof Error ? error.message : error);
    await api.from("backup_runs").insert({ started_at: started.toISOString(), ok: false, detail: reason.slice(0, 300) }).then(() => {}, () => {});
    throw new Error(reason);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Backup failed: ${clean(error.message)}`);
  process.exit(1);
});
