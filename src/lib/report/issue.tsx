import "server-only";
import { createHash } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import { oneAtATime, type Turn } from "@/lib/one-at-a-time";
import { readyFonts } from "@/lib/report/font-cache";
import type { createAdminClient } from "@/lib/supabase/admin";
import { consultIsLive, consultReport } from "./consult";
import { loadReportData } from "./data";
import { ReportDocument, TEMPLATE_VERSION } from "./document";
import { VYRA_ABOUT } from "./vyra";

type Admin = ReturnType<typeof createAdminClient>;
export type IssuedReport = { id: string; storage_path: string; sha256: string; version: number };

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function current(admin: Admin, assessmentId: string) {
  const { data } = await admin
    .from("report_documents")
    .select("id, storage_path, sha256, version")
    .eq("assessment_id", assessmentId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as IssuedReport | null) ?? null;
}

/** Call it when the request comes in, and pass the result to issueReport. */
export const reportTurn = oneAtATime();
const underWay = new Map<string, Promise<IssuedReport | null>>();

/**
 * Issues the one PDF report for a completed assessment, or returns it if it already exists.
 * The PDF is made once from stored data and kept unchanged; it is never rebuilt from today's profile.
 * Returns null if the customer had the report deleted. Throws BusyError while another report is being made here.
 */
export function issueReport(admin: Admin, assessmentId: string, turn = reportTurn()): Promise<IssuedReport | null> {
  // Opening a report while it is still being made waits for that one: making two at once can use up
  // the function's processor time.
  const running = underWay.get(assessmentId);
  if (running) return running;
  const work = issue(admin, assessmentId, turn).finally(() => underWay.delete(assessmentId));
  underWay.set(assessmentId, work);
  return work;
}

async function issue(admin: Admin, assessmentId: string, turn: Turn): Promise<IssuedReport | null> {
  const existing = await current(admin, assessmentId);
  if (existing) return existing;

  const { count: withdrawn } = await admin
    .from("deletion_requests")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", assessmentId)
    .eq("scope", "report")
    .neq("status", "cancelled");
  if (withdrawn) return null;

  // Sample wording is for design previews only and must never be sealed into a client's report.
  if (VYRA_ABOUT?.sample) throw new Error("The VYRA text in vyra.ts is sample text, not AEVORO's approved wording");

  const { data, file } = await turn(async () => {
    const data = await loadReportData(admin, assessmentId);
    // The consultant's wording goes into real reports only once a named professional approves it.
    const consult = consultIsLive()
      ? consultReport({ metrics: data.metrics, zoneMetrics: data.zoneMetrics, findings: data.findings, mainConcerns: data.mainConcerns, selfSkinType: data.selfSkinType, photoNotes: data.photoNotes })
      : null;
    await readyFonts();
    return { data, file: Buffer.from(await renderToBuffer(<ReportDocument data={data} vyra={VYRA_ABOUT} consult={consult} />)) };
  });
  let pdf = file;
  const path = `${data.customerId}/${assessmentId}/report-v1.pdf`;

  // The fixed path means only one PDF can ever be stored for version 1, even if two requests race.
  const upload = await admin.storage.from("reports").upload(path, pdf, { contentType: "application/pdf", upsert: false });
  if (upload.error) {
    await new Promise((r) => setTimeout(r, 400));
    const other = await current(admin, assessmentId);
    if (other) return other;
    // A call that stored the file but was cut off before recording it: record that file.
    const stored = await admin.storage.from("reports").download(path);
    if (!stored.data) throw new Error(`Could not store the report: ${upload.error.message}`);
    pdf = Buffer.from(await stored.data.arrayBuffer());
  }
  const { data: row, error } = await admin
    .from("report_documents")
    .insert({
      assessment_id: assessmentId,
      customer_id: data.customerId,
      version: 1,
      storage_path: path,
      sha256: sha256(pdf),
      template_version: TEMPLATE_VERSION,
    })
    .select("id, storage_path, sha256, version")
    .single();
  if (error) {
    const other = await current(admin, assessmentId);
    // Only a file that no record points to may go.
    if (!other) await admin.storage.from("reports").remove([path]);
    return other;
  }
  return row as IssuedReport;
}

/** Reads a stored report and checks it still matches its fingerprint. */
export async function readReport(admin: Admin, report: IssuedReport) {
  const file = await admin.storage.from("reports").download(report.storage_path);
  if (!file.data) throw new Error("Report file missing");
  const bytes = Buffer.from(await file.data.arrayBuffer());
  if (sha256(bytes) !== report.sha256) throw new Error("Report file does not match its fingerprint");
  return bytes;
}
