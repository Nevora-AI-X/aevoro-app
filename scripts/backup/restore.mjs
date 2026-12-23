// Restores a backup into an EMPTY, isolated Supabase project, then applies every deletion and withdrawal
// in the newest ledger, so nobody who was deleted comes back. It never runs against the live project.
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";

import { createClient } from "@supabase/supabase-js";
import { clean, COUNT_TABLES, each, need, open, pg, pipe, sha256, sql } from "./common.mjs";

const text = (value) => `'${String(value).replaceAll("'", "''")}'`;

/** The dump as SQL, without the default privileges of Supabase's own administrator: a hosted project refuses those. */
async function* statements(file) {
  const [cmd, args] = pg("pg_restore", ["-f", "-", "--no-owner", "-n", "public"]);
  const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  const ended = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`pg_restore stopped with code ${code}: ${clean(err)}`))));
  });
  ended.catch(() => {});
  child.stdin.on("error", () => {});
  createReadStream(file).pipe(child.stdin);
  yield "begin;\n";
  for await (const line of createInterface({ input: child.stdout, crlfDelay: 0 })) {
    if (!/^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public [^\t]*;$/.test(line)) yield `${line}\n`;
  }
  // Reached only when every line arrived: a dump cut short must not be committed.
  await ended;
  yield "commit;\n";
}

/** The scheduled clean-up inside the database. */
const scheduleJobs = (jobs) => `
create extension if not exists pg_cron with schema pg_catalog;
${jobs.map((j) => `select cron.schedule(${text(j.name)}, ${text(j.schedule)}, ${text(j.command)});`).join("\n")}`;

const quote = (value) => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;

/** Runs in one transaction: either every deletion and withdrawal is applied, or nothing is restored for use. */
const applyLedger = (ledger) => `
begin;
create temp table l as select ${quote(ledger)} as j;
select set_config('aevoro.deletion_process', 'on', true);
create temp table gone as select (a ->> 'id')::uuid as id, a ->> 'code' as code from l, jsonb_array_elements(j -> 'accounts') a where a ->> 'id' is not null;
create temp table gone_files as
  select 'assessment-images' as bucket, i.storage_path as name from public.assessment_images i
    where i.customer_id in (select id from gone) or i.id in (select (x ->> 'id')::uuid from l, jsonb_array_elements(j -> 'items') x where x ->> 'scope' = 'image')
  union all
  select 'reports', r.storage_path from public.report_documents r
    where r.customer_id in (select id from gone) or r.id in (select (x ->> 'id')::uuid from l, jsonb_array_elements(j -> 'items') x where x ->> 'scope' = 'report');
delete from public.legal_holds where customer_id in (select id from gone);
delete from public.customers where id in (select id from gone);
delete from auth.users u where u.id in (select id from gone) and not exists (select 1 from public.clinic_users s where s.id = u.id);
delete from public.assessment_images where id in (select (x ->> 'id')::uuid from l, jsonb_array_elements(j -> 'items') x where x ->> 'scope' = 'image');
delete from public.report_documents where id in (select (x ->> 'id')::uuid from l, jsonb_array_elements(j -> 'items') x where x ->> 'scope' = 'report');
alter table public.customers disable trigger user;
update public.customers c set status = x ->> 'status', clinic_id = (x ->> 'clinic_id')::uuid,
    shared_categories = array(select jsonb_array_elements_text(x -> 'shared')), clinic_linked_at = (x ->> 'linked_at')::timestamptz
  from l, jsonb_array_elements(j -> 'customers') x where c.id = (x ->> 'id')::uuid;
alter table public.customers enable trigger user;
insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_at)
  select (x ->> 'customer')::uuid, (x ->> 'type')::public.consent_type, (x ->> 'granted')::boolean, x ->> 'version', (x ->> 'at')::timestamptz
  from l, jsonb_array_elements(j -> 'consents') x
  join public.customers c on c.id = (x ->> 'customer')::uuid
  left join public.current_consents now_ on now_.customer_id = c.id and now_.consent_type = (x ->> 'type')::public.consent_type
  where now_.created_at is null or (x ->> 'at')::timestamptz > now_.created_at;
delete from public.consultation_answers a where not public.has_consent(a.customer_id,
  case when a.is_health then 'health_information' else 'lifestyle_questionnaire' end::public.consent_type);
-- Neither older backups nor older ledgers have the newsletter.
do $$ begin
  if to_regclass('public.newsletter_subscribers') is not null then
    update public.newsletter_subscribers n set stopped_at = (x ->> 'at')::timestamptz
      from l, jsonb_array_elements(coalesce(j -> 'newsletter_stops', '[]')) x where n.email = x ->> 'email';
  end if;
end $$;
-- Closed at once; the app's daily job then deletes them with their files.
update public.skin_assessments a set expires_at = now()
  where a.expires_at is null and not public.has_consent(a.customer_id, 'report_storage')
    and not exists (select 1 from public.treatment_photos p where p.assessment_id = a.id);
select json_build_object('accounts_removed_again', (select count(*) from gone), 'files_to_skip', (select coalesce(json_agg(bucket || '/' || name), '[]') from gone_files));
select set_config('aevoro.deletion_process', 'off', true);
commit;`;

async function main() {
  const [file, ledgerFile] = process.argv.slice(2);
  if (!file || !ledgerFile) throw new Error("Use: node scripts/backup/restore.mjs <backup.tar.age> <latest-ledger.tar.age>");
  const url = need("RESTORE_DB_URL");
  const apiUrl = need("RESTORE_SUPABASE_URL");
  const live = need("LIVE_SUPABASE_URL");
  // A hosted project's reference is the first part of its address and is also in its database address.
  const liveRef = /^([a-z]{20})\.supabase\.co$/.exec(new URL(live).host)?.[1];
  if (new URL(apiUrl).host === new URL(live).host || (liveRef && url.includes(liveRef))) {
    throw new Error("The target is the live project. Restore into a new, empty project instead.");
  }
  const key = need("BACKUP_AGE_KEY_FILE");
  const api = createClient(apiUrl, need("RESTORE_SECRET_KEY"), { auth: { persistSession: false } });
  if ((await sql(url, "select count(*) from auth.users")).trim() !== "0") throw new Error("The target project already has accounts. Restore into an empty one.");

  const began = Date.now();
  const work = await mkdtemp(path.join(os.tmpdir(), "aevoro-restore-"));
  try {
    const data = path.join(work, "data");
    await open(file, key, data);
    await open(ledgerFile, key, path.join(work, "ledger"));
    const manifest = JSON.parse(await readFile(path.join(data, "manifest.json"), "utf8"));
    const ledger = JSON.parse(await readFile(path.join(work, "ledger", "ledger.json"), "utf8"));
    for (const [name, hash] of Object.entries(manifest.parts)) {
      if ((await sha256(path.join(data, name))) !== hash) throw new Error(`${name} does not match its checksum`);
    }
    if (Date.parse(ledger.made_at) < Date.parse(manifest.made_at) - 60_000) throw new Error("The ledger is older than the backup. Use the newest ledger.");

    await sql(url, "drop schema if exists public cascade; create schema public; grant usage on schema public to anon, authenticated, service_role;");
    await sql(url, `set session_replication_role = replica;\n${await readFile(path.join(data, "auth.sql"), "utf8")}`);
    const [cmd, args] = pg("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", url]);
    await pipe(cmd, args, Readable.from(statements(path.join(data, "public.dump")), { objectMode: false }));
    const counts = JSON.parse(await sql(url, COUNT_TABLES));
    const different = Object.keys(manifest.counts).filter((t) => counts[t] !== manifest.counts[t]);
    if (different.length) throw new Error(`These tables don't have the expected number of rows: ${different.join(", ")}`);

    const printed = await sql(url, applyLedger(ledger));
    const applied = JSON.parse(printed.split("\n").find((line) => line.startsWith("{")));
    const skip = new Set(applied.files_to_skip);
    const goneFolders = new Set(ledger.accounts.map((a) => a.id));
    // Copies made before 23 December 2026 don't have the settings.
    const known = manifest.settings?.buckets ?? [...new Set(manifest.files.map((f) => f.bucket))].map((id) => ({ id, public: false }));
    for (const { id: bucket, public: open, limit, types } of known) {
      const { error } = await api.storage.createBucket(bucket, { public: open, fileSizeLimit: limit ?? undefined, allowedMimeTypes: types ?? undefined });
      if (error && !/exist/i.test(error.message)) throw new Error(`Could not make the ${bucket} store: ${error.message}`);
    }
    if (manifest.settings?.jobs.length) await sql(url, scheduleJobs(manifest.settings.jobs));
    let restored = 0;
    let skipped = 0;
    await each(manifest.files, 8, async (f) => {
      if (skip.has(`${f.bucket}/${f.name}`) || goneFolders.has(f.name.split("/")[0])) return void skipped++;
      const local = path.join(data, "files", f.bucket, f.name);
      if ((await sha256(local)) !== f.sha256) throw new Error(`A file in ${f.bucket} does not match its checksum`);
      const { error } = await api.storage.from(f.bucket).upload(f.name, await readFile(local), { contentType: f.type, upsert: false });
      if (error) throw new Error(`A file could not be restored to ${f.bucket}: ${error.message}`);
      restored++;
    });
    const back = await sql(url, `select count(*) from auth.users where id = any(array[${ledger.accounts.map((a) => `'${a.id}'`).join(",")}]::uuid[]) and id not in (select id from public.clinic_users)`);
    if (back.trim() !== "0") throw new Error("A deleted account is still in the restored copy");
    console.log(JSON.stringify({
      ok: true,
      backup_made_at: manifest.made_at,
      ledger_made_at: ledger.made_at,
      tables_checked: Object.keys(manifest.counts).length,
      rows_restored: Object.values(manifest.counts).reduce((a, b) => a + b, 0),
      deleted_accounts_kept_out: ledger.accounts.length,
      files_restored: restored,
      files_kept_out: skipped,
      settings_restored: Boolean(manifest.settings),
      seconds: Math.round((Date.now() - began) / 100) / 10,
    }));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Restore stopped: ${clean(error.message)}`);
  process.exit(1);
});
