import "server-only";
import { attachmentHeader, reportFileName } from "@/lib/report/file-name";
import { issueReport, readReport, reportTurn } from "@/lib/report/issue";
import { BusyError } from "@/lib/one-at-a-time";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Sends the stored PDF report of one assessment to whoever may see it (the customer, or clinic
 * staff the customer shares with). `db` is the signed-in person's own client and `userId` theirs.
 * With `prepareOnly` the report is only made, right after a scan, and nothing is sent or logged as opened.
 * Each download is checked against the report's fingerprint.
 */
export async function downloadReport(db: SupabaseClient, userId: string, id: string, prepareOnly = false, turn = reportTurn()) {
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });

  // Row-level security: this only finds the assessment if the signed-in person may see it.
  const { data: assessment } = await db
    .from("skin_assessments")
    .select("id, customer_id, report_number, status, full_name_at_assessment, assessed_at")
    .eq("id", id)
    .maybeSingle();
  if (!assessment || assessment.status !== "completed") return new Response("Not found", { status: 404 });
  if (!prepareOnly && assessment.customer_id !== userId) {
    // Every report a professional opens is audited; refused if the client no longer shares it.
    const { error } = await db.rpc("log_customer_view", { p_customer: assessment.customer_id, p_page: "report pdf" });
    if (error) return new Response("Not found", { status: 404 });
  }

  const admin = createAdminClient();
  let report;
  try {
    report = await issueReport(admin, id, turn);
  } catch (error) {
    if (error instanceof BusyError) return new Response("Another report is being prepared. Please try again in a moment.", { status: 503 });
    console.error("Report could not be issued", error);
    return new Response("The report is being prepared. Please try again in a minute.", { status: 503 });
  }
  if (!report) return new Response("This report was deleted at the customer's request.", { status: 410 });

  if (prepareOnly) return new Response(null, { status: 204 });

  let bytes: Buffer;
  try {
    bytes = await readReport(admin, report);
  } catch (error) {
    console.error("Report integrity check failed", error);
    return new Response("We couldn't verify this report. Please contact AEVORO.", { status: 500 });
  }

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentHeader(reportFileName(assessment)),
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
      "X-Report-Fingerprint": report.sha256,
    },
  });
}
