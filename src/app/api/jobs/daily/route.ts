import { createHash, timingSafeEqual } from "node:crypto";
import { mailer } from "@/lib/mail";
import { removeUnsavedAnalyses, runRetention, warnAboutBackups } from "@/lib/retention";
import { createAdminClient } from "@/lib/supabase/admin";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * The daily job: unsaved analyses, unused accounts and the backup check. Called by netlify/functions/daily.mts with
 * the job's own key. One part failing doesn't stop the others, and any failure makes the whole answer a failure.
 */
export async function POST(request: Request) {
  const key = process.env.JOB_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!key || !timingSafeEqual(digest(given), digest(key))) return Response.json({ error: "Not allowed" }, { status: 401 });

  const send = mailer();
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.URL)?.replace(/\/$/, "");
  const alertTo = process.env.ALERT_EMAIL;
  const admin = createAdminClient();
  const parts = {
    unsaved: () => removeUnsavedAnalyses(admin),
    unused: async () => {
      if (!send || !site) throw new Error("the mailbox or the site address is not set");
      return runRetention(admin, send, `${site}/login`);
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
  return Response.json({ ok, ...result }, { status: ok ? 200 : 500 });
}
