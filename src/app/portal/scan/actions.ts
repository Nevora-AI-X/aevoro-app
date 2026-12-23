"use server";

import { captureSchema } from "@/lib/assessments/capture";
import { recordScan, type ScanFailure } from "@/lib/assessments/record";
import type { ScanResult } from "@/lib/assessments/scan-result";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const MESSAGES: Record<ScanFailure | "age" | "capture", string> = {
  no_consent: "Photo processing consent is switched off. Turn it on in your privacy choices to analyse your skin.",
  no_transfer_consent: "Please accept the new privacy notice first. You'll find it on your dashboard.",
  no_storage_consent: "Saving photos is switched off. Turn it on in your privacy choices first.",
  deleting: "Your account is being deleted, so new analyses can't be started.",
  limit: "You've reached today's limit for skin analyses. Please try again tomorrow.",
  bad_image: "We couldn't read that photo. Please take a new one.",
  too_small: "That photo is too small. Please use the camera or a larger photo.",
  too_dark: "That photo is too dark. Face a window or a soft light and try again.",
  too_bright: "That photo has too much light. Move away from direct sun or strong lamps.",
  engine_unavailable: "The skin analysis isn't responding right now. Nothing was saved. Please try again in a few minutes.",
  photo_unsuitable:
    "The analysis couldn't see one clear, real face in this photo. Nothing was saved. Please take a new photo of your face only, facing the camera in even light.",
  monthly_limit: "You've used all your skin analyses for this month. You can run a new one from the 1st of next month.",
  ai_paused: "New skin analyses are paused for the moment. Nothing was saved. Please try again later.",
  save_failed: "We couldn't save your analysis. Nothing was saved. Please try again.",
  visit_closed: "This treatment record is closed, so no photo can be added to it.",
  not_shared: "This account doesn't share its record with a clinic.",
  age: "Enter your age in whole years, 18 or over.",
  capture: "The photo didn't pass the checks. Please take it again.",
};

const fail = (reason: keyof typeof MESSAGES): ScanResult => ({
  ok: false,
  reason,
  message: MESSAGES[reason],
  retry: reason === "engine_unavailable" || reason === "save_failed",
});

export async function submitScan(form: FormData): Promise<ScanResult> {
  const { customer, profile } = await requireCustomer();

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

  // The age is confirmed at every scan. If it changed, the profile gets a new version first,
  // so this assessment stores the confirmed age and older reports keep theirs.
  if (age !== profile.age_years) {
    const supabase = await createClient();
    const { error } = await supabase.rpc("update_profile", {
      p_full_name: profile.full_name,
      p_age_years: age,
      p_mobile: profile.mobile,
      p_country: profile.country,
      p_main_concerns: profile.main_concerns,
      p_gender: profile.gender,
      p_skin_type: profile.skin_type,
      p_skincare_routine: profile.skincare_routine,
      p_sensitivities: profile.sensitivities,
      p_previous_treatments: profile.previous_treatments,
      p_notes: profile.notes,
    });
    if (error) return fail("save_failed");
  }

  const outcome = await recordScan({
    customerId: customer.id,
    photo: Buffer.from(await photo.arrayBuffer()),
    capture,
  });
  return outcome.ok ? { ok: true, id: outcome.id, href: `/portal/assessments/${outcome.id}?new=1` } : fail(outcome.reason);
}
