import type { SupabaseClient } from "@supabase/supabase-js";
import { mailer } from "@/lib/mail";
import { removeUnsavedAnalyses, runRetention, warnAboutBackups } from "@/lib/retention";

/**
 * The daily job: unsaved analyses, unused accounts and the backup check. One part failing doesn't stop the others,
 * and any failure makes the whole result a failure.
 */
export async function runDailyJob(admin: SupabaseClient, site: string | undefined, alertTo: string | undefined) {
  const send = mailer();
  const parts = {
    unsaved: () => removeUnsavedAnalyses(admin),
    unused: async () => {
      if (!send || !site) throw new Error("the mailbox or the site address is not set");
      return runRetention(admin, send, `${site.replace(/\/$/, "")}/login`);
    },
    backup_warning_sent: async () => {
      if (!send || !alertTo) throw new Error("the mailbox or ALERT_EMAIL is not set");
      return warnAboutBackups(admin, send, alertTo);
    },
  };
  let ok = true;
  const result: Record<string, unknown> = {};
  for (const [name, run] of Object.entries(parts)) {
    try {
      const value = await run();
      result[name] = value;
      if (typeof value === "object" && value.failed) ok = false;
    } catch (error) {
      ok = false;
      result[name] = "failed";
      console.error(`Daily job, ${name}:`, error instanceof Error ? error.message : "failed");
    }
  }
  return { ok, ...result };
}
