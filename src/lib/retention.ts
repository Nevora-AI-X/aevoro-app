import type { SupabaseClient } from "@supabase/supabase-js";
import { carryOutDeletion } from "@/lib/deletion";
import { formatDate, formatDateTime } from "@/lib/format";
import type { SendMail } from "@/lib/mail";

type Due = {
  customer_id: string;
  full_name: string | null;
  email: string | null;
  last_active: string;
  delete_from: string | null;
  step: "remind" | "follow_up" | "delete";
};

const NOTICE_DAYS = 30;

/** The reminder. The date is counted from today for the first one, and is the stored date for the second. */
export function reminderMail(a: Pick<Due, "full_name" | "last_active" | "delete_from">, signIn: string, now = new Date()) {
  const deadline = formatDate(a.delete_from ?? new Date(now.getTime() + NOTICE_DAYS * 86400e3).toISOString());
  return {
    subject: a.delete_from ? "Last reminder: your AEVORO account will be deleted" : "Your AEVORO account is not being used",
    text: `Hello ${a.full_name ?? ""},

You haven't used your AEVORO account since ${formatDate(a.last_active)}.

To keep it, please sign in before ${deadline}:
${signIn}

If you don't, we will delete your account, photos and reports, and they can't be brought back. You don't need to do anything if that is what you want.

AEVORO`,
  };
}

export type RetentionResult = { reminded: number; followed_up: number; deleted: number; failed: number };

/**
 * The daily job for unused accounts. Each step is checked again by the database when it is recorded,
 * so a customer who signs in while this runs keeps the account. What fails today is tried again tomorrow.
 */
export async function runRetention(admin: SupabaseClient, send: SendMail, signIn: string): Promise<RetentionResult> {
  const result: RetentionResult = { reminded: 0, followed_up: 0, deleted: 0, failed: 0 };
  const { data, error } = await admin.rpc("retention_due");
  if (error) throw new Error(`Could not list the unused accounts: ${error.message}`);

  // Deletions the job started but couldn't finish, for example because storage was unavailable.
  const { data: open, error: openError } = await admin
    .from("deletion_requests")
    .select("id")
    .in("status", ["requested", "verified"])
    .like("reason", "Unused account, reminder sent%");
  if (openError) throw new Error(`Could not list the unfinished deletions: ${openError.message}`);
  for (const request of open) await finish(request.id);

  for (const due of (data ?? []) as Due[]) {
    if (due.step === "delete") {
      const { data: request, error: refused } = await admin.rpc("start_unused_deletion", { p_customer: due.customer_id, p_actor: null });
      // The customer came back a moment ago.
      if (refused) continue;
      await finish(request as string);
      continue;
    }
    let problem: string | null = null;
    try {
      if (!due.email) throw new Error("no email address");
      await send({ to: due.email, ...reminderMail(due, signIn) });
    } catch (e) {
      // The mail server's message can repeat the address, so only its code is kept.
      problem = (e as { code?: string }).code ?? (e instanceof Error && e.message === "no email address" ? e.message : "not sent");
    }
    const { error: notSaved } = await admin.rpc("retention_email_result", { p_customer: due.customer_id, p_step: due.step, p_error: problem });
    if (notSaved) throw new Error(`Could not record the reminder: ${notSaved.message}`);
    if (problem) result.failed++;
    else if (due.step === "remind") result.reminded++;
    else result.followed_up++;
  }
  return result;

  async function finish(request: string) {
    try {
      await carryOutDeletion(admin, request, null);
      result.deleted++;
    } catch (e) {
      result.failed++;
      console.error("Unused account not deleted yet", request, e instanceof Error ? e.message : "unknown error");
    }
  }
}

/** Deletes the analyses whose customer chose not to save them, files first. What fails is tried again tomorrow. */
export async function removeUnsavedAnalyses(admin: SupabaseClient) {
  const { data, error } = await admin.rpc("expired_assessments");
  if (error) throw new Error(`Could not list the unsaved analyses: ${error.message}`);
  let removed = 0;
  let failed = 0;
  for (const a of data as { id: string; photos: string[]; reports: string[] }[]) {
    try {
      for (const [bucket, paths] of [["assessment-images", a.photos], ["reports", a.reports]] as const) {
        if (!paths.length) continue;
        const { error: kept } = await admin.storage.from(bucket).remove(paths);
        if (kept) throw new Error(`files in ${bucket}: ${kept.message}`);
      }
      const { error: refused } = await admin.rpc("remove_expired_assessment", { p_assessment: a.id });
      if (refused) throw new Error(refused.message);
      removed++;
    } catch (e) {
      failed++;
      console.error("Unsaved analysis not deleted yet", a.id, e instanceof Error ? e.message : "unknown error");
    }
  }
  return { removed, failed };
}

/** Emails AEVORO when the last good backup is more than 26 hours old, or none exists. */
export async function warnAboutBackups(admin: SupabaseClient, send: SendMail, to: string) {
  const { data, error } = await admin.rpc("admin_backup_status");
  if (error) throw new Error(`Could not read the backup status: ${error.message}`);
  const status = (data as { last_good: string | null; last_failure: string | null; overdue: boolean }[])[0];
  if (!status?.overdue) return false;
  await send({
    to,
    subject: "AEVORO backup is missing",
    text: `The last good backup was ${status.last_good ? formatDateTime(status.last_good) : "never made"}.\n${status.last_failure ? `The latest attempt failed: ${status.last_failure}\n` : "No failed attempt was recorded, so the backup probably didn't start.\n"}\nPlease run it again and check it finishes.`,
  });
  return true;
}
