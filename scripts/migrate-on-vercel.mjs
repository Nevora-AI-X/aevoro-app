// Brings the Supabase database up to date before a Vercel production build.
// It uses the database settings that Vercel's Supabase integration adds to the project,
// applies any migrations the database doesn't have yet, and never changes past migrations.
// Everywhere else (local builds, preview builds) it does nothing.
import { spawnSync } from "node:child_process";

const env = process.env;
if (env.VERCEL_ENV !== "production") {
  console.log("Database update skipped: not a Vercel production build.");
  process.exit(0);
}

const targets = [];
if (env.POSTGRES_URL_NON_POOLING) targets.push(["direct", env.POSTGRES_URL_NON_POOLING]);
if (env.POSTGRES_POOLER_HOST && env.POSTGRES_PASSWORD && env.SUPABASE_PROJECT_REF) {
  // Session pooler: reachable over IPv4, and keeps one session per connection as migrations need.
  const user = encodeURIComponent(`postgres.${env.SUPABASE_PROJECT_REF}`);
  const pass = encodeURIComponent(env.POSTGRES_PASSWORD);
  targets.push(["session pooler", `postgresql://${user}:${pass}@${env.POSTGRES_POOLER_HOST}:5432/postgres?sslmode=require`]);
}
if (targets.length === 0) {
  console.log("Database update skipped: no Supabase database is connected to this Vercel project yet.");
  process.exit(0);
}

for (const [name, url] of targets) {
  console.log(`Updating the database (${name} connection)…`);
  const run = spawnSync(
    "npx",
    ["supabase", "db", "push", `--remote=${url}`, "--include-all", "--include-seed", "--skip-vault", "--yes"],
    { stdio: ["ignore", "inherit", "inherit"], env: { ...env, SUPABASE_YES: "1", SUPABASE_TELEMETRY_DISABLED: "1" } },
  );
  if (run.status === 0) {
    console.log("Database is up to date.");
    process.exit(0);
  }
  console.log(`The ${name} connection didn't work.`);
}
console.error("Couldn't update the database, so the build stops here and the last working version stays live.");
process.exit(1);
