"use server";

import { refresh } from "next/cache";
import { captureSchema } from "@/lib/assessments/capture";
import { recordScan, type ScanFailure } from "@/lib/assessments/record";
import type { ScanResult } from "@/lib/assessments/scan-result";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Timing } from "@/lib/treatments";
import type { FormState } from "@/lib/validation";

const MESSAGES: Record<ScanFailure | "age" | "capture" | "visit", string> = {
  no_storage_consent: "The client has not agreed to saving photos, so a before or after photo can't be kept. They can change this on their own Privacy page.",
  no_transfer_consent: "The client needs to accept AEVORO's new privacy notice in their own account before a new photo can be analysed.",
  no_consent: "The client has switched off photo processing, so no photo can be analysed.",
  deleting: "This client's account is being deleted, so new analyses can't be started.",
  limit: "This client has reached today's limit for skin analyses.",
  bad_image: "We couldn't read that photo. Please take a new one.",
  too_small: "That photo is too small. Please use the camera or a larger photo.",
  too_dark: "That photo is too dark. Use a brighter, even light.",
  too_bright: "That photo has too much light. Avoid direct sun or strong lamps.",
  engine_unavailable: "The skin analysis isn't responding right now. Nothing was saved. Please try again in a few minutes.",
  photo_unsuitable:
    "The analysis couldn't see one clear, real face in this photo. Nothing was saved. Please take a new photo of the client's face only, in even light.",
  monthly_limit: "This client has used their skin analyses for this month.",
  ai_paused:
    "New skin analyses are paused because this month's AI spending cap is reached. Nothing was saved. The AEVORO administrator can raise the cap.",
  save_failed: "We couldn't save the analysis. Nothing was saved. Please try again.",
  visit_closed: "This visit is marked as entered in error, so no photo can be added to it.",
  not_shared: "The client has stopped sharing their record with your clinic.",
  age: "Enter the client's age in whole years, 18 or over.",
  capture: "The photo didn't pass the checks. Please take it again.",
  visit: "This visit can't be found.",
};

const fail = (reason: keyof typeof MESSAGES): ScanResult => ({
  ok: false,
  reason,
  message: MESSAGES[reason],
  retry: reason === "engine_unavailable" || reason === "save_failed",
});

/** A photo of the client taken at the clinic, before or after the treatment of this visit. */
export async function submitClinicScan(sessionId: string, timing: Timing, form: FormData): Promise<ScanResult> {
  const { staff } = await requireStaff();
  if (timing !== "before" && timing !== "after") return fail("visit");
  const supabase = await createClient();
  // Row-level security: the visit is found only if this professional may see the client.
  const { data: visit } = await supabase.from("treatment_sessions").select("id, customer_id, status").eq("id", sessionId).maybeSingle();
  if (!visit) return fail("visit");
  if (visit.status !== "active") return fail("visit_closed");

  const age = Number(form.get("age"));
  if (!Number.isInteger(age) || age < 18 || age > 120) return fail("age");
  const photo = form.get("photo");
  if (!(photo instanceof Blob) || photo.size === 0 || photo.size > 8 * 1024 * 1024) return fail("bad_image");
  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) return fail("bad_image");
  let capture;
  try {
    capture = captureSchema.parse(JSON.parse(String(form.get("capture") ?? "")));
  } catch {
    return fail("capture");
  }

  // The client confirms their age at every scan; a change becomes a new profile version first.
  const { error: ageError } = await supabase.rpc("staff_confirm_age", { p_customer: visit.customer_id, p_age: age });
  if (ageError) return fail("save_failed");

  const outcome = await recordScan({
    customerId: visit.customer_id,
    photo: Buffer.from(await photo.arrayBuffer()),
    capture,
    clinic: { staffId: staff.id, sessionId, timing },
  });
  return outcome.ok ? { ok: true, id: outcome.id, href: `/clinic/sessions/${sessionId}?photo=${timing}` } : fail(outcome.reason);
}

export async function markInError(sessionId: string, _prev: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 3) return { errors: { reason: ["Say briefly why this visit is wrong"] } };
  if (reason.length > 500) return { errors: { reason: ["Please keep this under 500 characters"] } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_treatment_in_error", { p_session: sessionId, p_reason: reason });
  if (error) return { message: "We couldn't update this visit. Please try again." };
  refresh();
  return { ok: true, message: "The visit is marked as entered in error. It stays in the record, crossed out." };
}
