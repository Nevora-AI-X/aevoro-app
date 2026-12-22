"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { NOTICE_VERSION } from "@/lib/options";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, profileFields, registrationSchema, type FormState } from "@/lib/validation";

export async function completeRegistration(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const raw = {
    ...profileFields(form),
    consentPrivacy: form.get("consentPrivacy") ?? undefined,
    consentImages: form.get("consentImages") ?? undefined,
    consentReports: form.get("consentReports") ?? undefined,
    consentTransfer: form.get("consentTransfer") ?? undefined,
    consentMarketing: form.get("consentMarketing") ?? undefined,
    consentClinic: form.get("consentClinic") ?? undefined,
  };
  const parsed = registrationSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw };

  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_customer", {
    p_full_name: d.fullName,
    p_age_years: d.age,
    p_mobile: d.mobile,
    p_country: d.country,
    p_main_concerns: d.mainConcerns,
    p_notice_version: NOTICE_VERSION,
    p_consent_privacy: true,
    p_consent_image_processing: true,
    p_consent_report_storage: true,
    p_consent_overseas_transfer: true,
    p_consent_marketing: d.consentMarketing === "on",
    p_consent_clinic_sharing: d.consentClinic === "on",
    p_gender: d.gender ?? null,
    p_skin_type: d.skinType ?? null,
    p_skincare_routine: d.skincareRoutine ?? null,
    p_sensitivities: d.sensitivities ?? null,
    p_previous_treatments: d.previousTreatments ?? null,
    p_notes: d.notes ?? null,
  });
  if (error) {
    if (/already registered/.test(error.message)) redirect("/portal");
    return { message: "We couldn't save your profile. Please try again.", values: raw };
  }
  redirect("/portal?welcome=1");
}
