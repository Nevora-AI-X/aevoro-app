// Brings the Supabase database up to date before a production build on Netlify or Vercel.
// It reads the database connection from the host's environment variables (SUPABASE_DB_URL,
// or the ones Vercel's Supabase integration adds), applies any migrations the database
// doesn't have yet, and never changes past migrations.
// Everywhere else (local builds, deploy previews, branch deploys) it does nothing.
import { spawnSync } from "node:child_process";

const env = process.env;
const production = env.CONTEXT === "production" || env.VERCEL_ENV === "production";
if (!production) {
  console.log("Database update skipped: not a production build.");
  process.exit(0);
}

const targets = [];
if (env.SUPABASE_DB_URL) targets.push(["database", env.SUPABASE_DB_URL.trim()]);
if (env.POSTGRES_URL_NON_POOLING) targets.push(["direct", env.POSTGRES_URL_NON_POOLING]);
if (env.POSTGRES_POOLER_HOST && env.POSTGRES_PASSWORD && env.SUPABASE_PROJECT_REF) {
  // Session pooler: reachable over IPv4, and keeps one session per connection as migrations need.
  const user = encodeURIComponent(`postgres.${env.SUPABASE_PROJECT_REF}`);
  const pass = encodeURIComponent(env.POSTGRES_PASSWORD);
  targets.push(["session pooler", `postgresql://${user}:${pass}@${env.POSTGRES_POOLER_HOST}:5432/postgres?sslmode=require`]);
}
if (targets.length === 0) {
  console.log("Database update skipped: SUPABASE_DB_URL is not set for this site yet.");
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
