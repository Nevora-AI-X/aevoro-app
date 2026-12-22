"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireCustomer } from "@/lib/auth";
import { NOTICE_VERSION } from "@/lib/options";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, profileFields, profileSchema, type FormState } from "@/lib/validation";

export async function updateProfile(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const raw = profileFields(form);
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw };

  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_profile", {
    p_full_name: d.fullName,
    p_age_years: d.age,
    p_mobile: d.mobile,
    p_country: d.country,
    p_main_concerns: d.mainConcerns,
    p_gender: d.gender ?? null,
    p_skin_type: d.skinType ?? null,
    p_skincare_routine: d.skincareRoutine ?? null,
    p_sensitivities: d.sensitivities ?? null,
    p_previous_treatments: d.previousTreatments ?? null,
    p_notes: d.notes ?? null,
  });
  if (error) return { message: "We couldn't save your changes. Please try again.", values: raw };
  refresh();
  return { ok: true, message: "Profile saved. Your earlier reports keep the details from the day they were made." };
}

const CHANGEABLE = ["image_processing", "health_information", "clinic_sharing", "marketing"] as const;

export async function updateConsents(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const supabase = await createClient();
  for (const type of CHANGEABLE) {
    // Only what the person changed on this page: a page left open must not undo a newer choice.
    if ((form.get(type) === "on") === (form.get(`was:${type}`) === "on")) continue;
    const { error } = await supabase.rpc("set_consent", {
      p_type: type,
      p_granted: form.get(type) === "on",
      p_notice_version: NOTICE_VERSION,
    });
    if (error) return { message: "We couldn't save your choices. Please try again." };
  }
  refresh();
  return { ok: true, message: "Your choices are saved." };
}

const deletionSchema = z.object({
  confirm: z.literal("on", { message: "Tick the box to confirm you understand" }),
  reason: z.string().trim().max(500, "Please keep this under 500 characters").optional(),
});

export async function requestAccountDeletion(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const parsed = deletionSchema.safeParse({
    confirm: form.get("confirm") ?? undefined,
    reason: (form.get("reason") as string | null) ?? undefined,
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_deletion", {
    p_scope: "account",
    p_target: null,
    p_reason: parsed.data.reason || null,
  });
  if (error) {
    if (/already in progress/.test(error.message)) return { ok: true, message: "Your deletion request is already in progress." };
    return { message: "We couldn't send your request. Please try again." };
  }
  refresh();
  return { ok: true, message: "Your deletion request has been received." };
}

/** Links a clinic by its code, or stops sharing with the linked clinic (intent "unlink"). */
export async function changeClinic(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const supabase = await createClient();
  if (form.get("intent") === "unlink") {
    const { error } = await supabase.rpc("unlink_clinic", { p_notice_version: NOTICE_VERSION });
    if (error) return { message: "We couldn't stop sharing. Please try again." };
    refresh();
    return { ok: true, message: "Your clinic can no longer see your record. Treatments they recorded stay in your history." };
  }
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return { errors: { code: ["Enter the code your clinic gave you, for example KL0001"] }, values: { code } };
  const { data, error } = await supabase.rpc("link_clinic", { p_code: code, p_notice_version: NOTICE_VERSION });
  if (error) {
    if (/not found/.test(error.message)) return { errors: { code: ["We couldn't find a clinic with that code. Check it with your clinic."] }, values: { code } };
    return { message: "We couldn't link the clinic. Please try again.", values: { code } };
  }
  refresh();
  return { ok: true, message: `Your record is now shared with ${String(data)}.` };
}
