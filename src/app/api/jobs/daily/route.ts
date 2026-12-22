import { createHash, timingSafeEqual } from "node:crypto";
import { mailer } from "@/lib/mail";
import { runRetention, warnAboutBackups } from "@/lib/retention";
import { createAdminClient } from "@/lib/supabase/admin";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** The daily job: unused accounts and the backup check. Called by netlify/functions/daily.mts with the job's own key. */
export async function POST(request: Request) {
  const key = process.env.JOB_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!key || !timingSafeEqual(digest(given), digest(key))) return Response.json({ error: "Not allowed" }, { status: 401 });

  const send = mailer();
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.URL;
  if (!send || !site) {
    console.error("Daily job did not run: the mailbox or the site address is not set");
    return Response.json({ error: "Email is not set up" }, { status: 503 });
  }
  const admin = createAdminClient();
  // One part failing must not stop the other.
  const [backups, retention] = await Promise.allSettled([
    process.env.ALERT_EMAIL ? warnAboutBackups(admin, send, process.env.ALERT_EMAIL) : Promise.reject(new Error("ALERT_EMAIL is not set")),
    runRetention(admin, send, `${site.replace(/\/$/, "")}/login`),
  ]);
  for (const part of [backups, retention]) {
    if (part.status === "rejected") console.error("Daily job", part.reason instanceof Error ? part.reason.message : "failed");
  }
  const ok = backups.status === "fulfilled" && retention.status === "fulfilled" && retention.value.failed === 0;
  return Response.json(
    { ok, backup_warning_sent: backups.status === "fulfilled" ? backups.value : null, retention: retention.status === "fulfilled" ? retention.value : null },
    { status: ok ? 200 : 500 },
  );
}
