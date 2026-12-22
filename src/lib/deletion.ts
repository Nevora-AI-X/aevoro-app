import type { SupabaseClient } from "@supabase/supabase-js";

const BUCKETS = ["assessment-images", "reports"] as const;
const PAGE = 100;

type Admin = SupabaseClient;

/** Every file under a folder, including sub-folders (reports sit in one folder per assessment). */
async function filesUnder(admin: Admin, bucket: string, folder: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: PAGE, offset });
    if (error) throw new Error(`Could not list ${bucket}: ${error.message}`);
    for (const entry of data) {
      const path = `${folder}/${entry.name}`;
      if (entry.id) files.push(path);
      else files.push(...(await filesUnder(admin, bucket, path)));
    }
    if (data.length < PAGE) return files;
  }
}

async function removeFiles(admin: Admin, bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += PAGE) {
    const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + PAGE));
    if (error) throw new Error(`Could not remove files from ${bucket}: ${error.message}`);
  }
}

async function removeCustomerFiles(admin: Admin, customerId: string) {
  for (const bucket of BUCKETS) {
    await removeFiles(admin, bucket, await filesUnder(admin, bucket, customerId));
    if ((await filesUnder(admin, bucket, customerId)).length) throw new Error(`Files remain in ${bucket}`);
  }
}

/** The file behind a request to delete one photo or one report. */
async function removeSingleFile(admin: Admin, scope: "image" | "report", targetId: string, customerId: string) {
  const { data, error } = await admin
    .from(scope === "image" ? "assessment_images" : "report_documents")
    .select("storage_path")
    .eq("id", targetId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) throw new Error(`Could not find the file: ${error.message}`);
  if (data) await removeFiles(admin, scope === "image" ? "assessment-images" : "reports", [data.storage_path]);
}

/** AEVORO has a documented reason to keep this record for now. */
export class LegalHoldError extends Error {
  constructor() {
    super("This account is on legal hold");
  }
}

/**
 * Carries out a deletion request: files first, then the records, then the sign-in account.
 * Each step can be repeated, so calling it again finishes a deletion that stopped half-way.
 * Someone who also works in AEVORO or a clinic keeps their sign-in for that work.
 * The caller must have checked that the person asking may do this. The daily job has no person: executedBy is null.
 */
export async function carryOutDeletion(admin: Admin, requestId: string, executedBy: string | null) {
  const { data: request, error } = await admin
    .from("deletion_requests")
    .select("scope, status, customer_id, target_id, requested_by")
    .eq("id", requestId)
    .single();
  if (error) throw new Error(`Could not read the request: ${error.message}`);
  const customerId = (request.customer_id ?? request.requested_by) as string | null;
  if (!customerId) throw new Error("The request has no customer");

  if (request.status !== "executed") {
    // Checked before any file goes. The database checks again when the records are deleted.
    const { data: held, error: unknown } = await admin.rpc("on_legal_hold", { p_customer: customerId });
    if (unknown) throw new Error(`Could not check for a legal hold: ${unknown.message}`);
    if (held) throw new LegalHoldError();
    if (request.scope === "account") await removeCustomerFiles(admin, customerId);
    else await removeSingleFile(admin, request.scope, request.target_id, customerId);
    const { error: failed } = await admin.rpc("execute_deletion", { p_request: requestId, p_executed_by: executedBy });
    if (failed) throw new Error(`Could not delete the records: ${failed.message}`);
  }
  if (request.scope !== "account") return;

  // A photo being saved during the first pass would have landed after it. No new one can start now.
  await removeCustomerFiles(admin, customerId);

  const [customer, staff] = await Promise.all([
    admin.from("customers").select("id").eq("id", customerId).maybeSingle(),
    admin.from("clinic_users").select("id").eq("id", customerId).maybeSingle(),
  ]);
  if (customer.error || staff.error) throw new Error("Could not check the sign-in account");
  if (customer.data || staff.data) return;
  const { error: signIn } = await admin.auth.admin.deleteUser(customerId);
  if (signIn && signIn.status !== 404) throw new Error(`Could not delete the sign-in: ${signIn.message}`);
  const { error: log } = await admin.rpc("remove_sign_in_log", { p_customer: customerId });
  if (log) throw new Error(`Could not clear the sign-in log: ${log.message}`);
}
