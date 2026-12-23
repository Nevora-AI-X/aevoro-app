import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

export function need(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See scripts/backup/README.md.`);
  return value;
}

/** PG_TOOLS can put a command in front, for example "docker exec -i my-db" when the tools are inside a container. */
export function pg(tool, args) {
  const words = [...(process.env.PG_TOOLS ? process.env.PG_TOOLS.split(" ") : []), tool, ...args];
  return [words[0], words.slice(1)];
}

/** Runs SQL and returns the text it prints. Errors never include the connection address, which holds the password. */
export async function sql(url, text) {
  const [cmd, args] = pg("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", url]);
  return pipe(cmd, args, text);
}

export function pipe(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    let err = "";
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.stdin.on("error", () => {});
    child.on("close", (code) =>
      code === 0 ? resolve(Buffer.concat(out).toString()) : reject(new Error(`${cmd} stopped with code ${code}: ${clean(err)}`)),
    );
    if (input && typeof input.pipe === "function") {
      input.on("error", (error) => {
        child.kill();
        reject(error);
      });
      input.pipe(child.stdin);
    } else child.stdin.end(input ?? "");
  });
}

export const clean = (text) => String(text).replace(/postgres(ql)?:\/\/\S+/g, "[database address]").slice(0, 600);

export async function command(cmd, args) {
  return (await run(cmd, args, { maxBuffer: 64 * 1024 * 1024 })).stdout;
}

export function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file).on("data", (d) => hash.update(d)).on("end", () => resolve(hash.digest("hex"))).on("error", reject);
  });
}

/** Opens an encrypted copy into a folder. */
export async function open(file, key, folder) {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const age = spawn("age", ["-d", "-i", key, file], { stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  age.stderr.on("data", (d) => (err += d));
  const opened = new Promise((resolve, reject) => {
    age.on("error", reject);
    age.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`The backup could not be opened: ${clean(err)}`))));
  });
  await Promise.all([pipe("tar", ["-C", folder, "-xf", "-", "--no-same-owner"], age.stdout), opened]);
}

/** Runs a job over a list, a few at a time. */
export async function each(list, limit, job) {
  const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await job(item);
  }));
}

export const COUNT_TABLES = `
  select coalesce(json_object_agg(t, n), '{}') from (
    select format('%I.%I', table_schema, table_name) as t,
      (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::int as n
    from information_schema.tables
    where table_type = 'BASE TABLE'
      and (table_schema = 'public' or (table_schema = 'auth' and table_name in ('users', 'identities', 'mfa_factors')))
  ) c`;
