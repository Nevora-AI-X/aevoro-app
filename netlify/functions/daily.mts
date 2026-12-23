import { createClient } from "@supabase/supabase-js";
import { runDailyJob } from "../../src/lib/daily-job";

// The app's daily job, at 02:00 UTC, which is 10:00 in Malaysia. It runs here and not behind a web address: only
// Netlify's own clock can start it, and it works while the site is private.
export default async function daily() {
  // netlify.toml's values exist only while the site is built, so the database's public address is repeated here.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://emapepscsgycmvoicatf.supabase.co";
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await runDailyJob(admin, process.env.NEXT_PUBLIC_SITE_URL ?? process.env.URL, process.env.ALERT_EMAIL);
  console.log("Daily job", JSON.stringify(result));
  if (!result.ok) throw new Error("Part of the daily job failed. The lines above say which.");
}

export const config = { schedule: "0 2 * * *" };
