import { runDailyJob } from "@/lib/daily-job";
import { createAdminClient } from "@/lib/supabase/admin";
import { json, serve } from "./shared";

// The app's daily job, started by the database's own clock (public.start_daily_job, 02:00 UTC, 10:00 in Malaysia).
// The database makes the key itself and checks it, so nobody has to type or store one.
serve(async (req) => {
  const admin = createAdminClient();
  const { data: known } = await admin.rpc("is_daily_job_key", { p_key: req.headers.get("x-job-key") ?? "" });
  if (known !== true) return json(401, { error: "key" });
  const env = process.env;
  const result = await runDailyJob(admin, env.APP_URL ?? env.APP_ORIGINS?.split(",")[0], env.ALERT_EMAIL || env.ENQUIRY_MAILBOX || "info@aevoroscience.com");
  console.log("Daily job", JSON.stringify(result));
  return json(result.ok ? 200 : 500, result);
});
