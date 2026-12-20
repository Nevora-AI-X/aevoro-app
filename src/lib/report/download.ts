import "server-only";
import { attachmentHeader, reportFileName } from "@/lib/report/file-name";
import { issueReport, readReport } from "@/lib/report/issue";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Sends the stored PDF report of one assessment to whoever may see it (the customer, or clinic
 * staff the customer shares with). Each download is checked against the report's fingerprint.
 */
export async function downloadReport(id: string, onAllowed?: (customerId: string) => Promise<boolean>) {
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return new Response("Please sign in", { status: 401 });

  // Row-level security: this only finds the assessment if the signed-in person may see it.
  const { data: assessment } = await supabase
    .from("skin_assessments")
    .select("id, customer_id, report_number, status, full_name_at_assessment, assessed_at")
    .eq("id", id)
    .maybeSingle();
  if (!assessment || assessment.status !== "completed") return new Response("Not found", { status: 404 });
  if (onAllowed && !(await onAllowed(assessment.customer_id))) return new Response("Not found", { status: 404 });

  const admin = createAdminClient();
  let report;
  try {
    report = await issueReport(admin, id);
  } catch (error) {
    console.error("Report could not be issued", error);
    return new Response("The report is being prepared. Please try again in a minute.", { status: 503 });
  }
  if (!report) return new Response("This report was deleted at the customer's request.", { status: 410 });

  let bytes: Buffer;
  try {
    bytes = await readReport(admin, report);
  } catch (error) {
    console.error("Report integrity check failed", error);
    return new Response("We couldn't verify this report. Please contact AEVORA.", { status: 500 });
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
