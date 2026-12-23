"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { carryOutDeletion, LegalHoldError } from "@/lib/deletion";
import { newInviteToken } from "@/lib/invites";
import { COUNTRIES } from "@/lib/options";
import { siteOrigin } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, type FormState } from "@/lib/validation";

/** The link is shown once, right after it is made: only its fingerprint is stored. */
export type InviteState = FormState & { invite?: { link: string; fullName: string; email: string; clinicName: string } };

const personSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the professional's full name").max(120, "Name is too long"),
  email: z.email("Enter a valid email address").max(254).transform((v) => v.toLowerCase()),
});
const clinicSchema = personSchema.extend({
  clinicName: z.string().trim().min(2, "Enter the clinic's name").max(120, "Name is too long"),
  country: z.enum(COUNTRIES.map((c) => c.value), { message: "Choose the clinic's country" }),
  purchaseReference: z.string().trim().max(120, "Please keep this under 120 characters"),
});

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function inviteError(error: { message: string }, values: Record<string, unknown>): InviteState {
  if (/already has an AEVORO account/.test(error.message)) {
    return { errors: { email: ["This email already has an AEVORO account. Use a different email for the clinic."] }, values };
  }
  if (/open invitation from another clinic/.test(error.message)) {
    return { errors: { email: ["This email already has an open link from another clinic. Cancel that one first."] }, values };
  }
  if (/Switch the clinic on/.test(error.message)) return { message: "Switch the clinic on before inviting someone.", values };
  return { message: "We couldn't save this. Please try again.", values };
}

export async function addClinic(_prev: InviteState, form: FormData): Promise<InviteState> {
  await requireAdmin();
  const values = {
    clinicName: text(form, "clinicName"),
    country: text(form, "country"),
    purchaseReference: text(form, "purchaseReference"),
    fullName: text(form, "fullName"),
    email: text(form, "email").trim(),
  };
  const parsed = clinicSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { clinicName, country, purchaseReference, fullName, email } = parsed.data;
  const { token, hash } = newInviteToken();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_add_clinic", {
    p_name: clinicName,
    p_country: country,
    p_purchase_reference: purchaseReference,
    p_full_name: fullName,
    p_email: email,
    p_token_hash: hash,
  });
  if (error) return inviteError(error, values);
  refresh();
  return { ok: true, invite: { link: `${await siteOrigin()}/join/${token}`, fullName, email, clinicName } };
}

/** Invites another professional. For someone who hasn't joined yet, the new link replaces their old one. */
export async function inviteProfessional(clinicId: string, clinicName: string, _prev: InviteState, form: FormData): Promise<InviteState> {
  await requireAdmin();
  const values = { fullName: text(form, "fullName"), email: text(form, "email").trim() };
  const parsed = personSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { token, hash } = newInviteToken();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_invite_professional", {
    p_clinic: clinicId,
    p_full_name: parsed.data.fullName,
    p_email: parsed.data.email,
    p_token_hash: hash,
  });
  if (error) return inviteError(error, values);
  refresh();
  return { ok: true, invite: { link: `${await siteOrigin()}/join/${token}`, ...parsed.data, clinicName } };
}

const FAILED: FormState = { message: "We couldn't save this. Please try again." };

export async function cancelInvite(inviteId: string): Promise<FormState> {
  await requireAdmin();
  const { error } = await (await createClient()).rpc("admin_cancel_invite", { p_invite: inviteId });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

export async function setClinicActive(clinicId: string, active: boolean): Promise<FormState> {
  await requireAdmin();
  const { error } = await (await createClient()).rpc("admin_set_clinic_active", { p_clinic: clinicId, p_active: active });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

export async function setProfessionalActive(userId: string, active: boolean): Promise<FormState> {
  await requireAdmin();
  const { error } = await (await createClient()).rpc("admin_set_professional_active", { p_user: userId, p_active: active });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** Permanently carries out one deletion request: files, records, then the sign-in. Safe to press again. */
export async function finishDeletion(requestId: string): Promise<FormState> {
  const { user } = await requireAdmin();
  // The database checks the administrator's rights again and says which requests are open.
  const { data } = await (await createClient()).rpc("admin_deletion_requests");
  if (!((data ?? []) as { id: string }[]).some((r) => r.id === requestId)) {
    return { message: "This request is no longer open. Please refresh the page." };
  }
  try {
    await carryOutDeletion(createAdminClient(), requestId, user.id);
  } catch (e) {
    if (e instanceof LegalHoldError) return { message: "This customer is on legal hold. Release the hold first." };
    console.error("Deletion not finished", requestId, e instanceof Error ? e.message : "unknown error");
    return { message: "The deletion didn't finish. Nothing is lost by trying again." };
  }
  refresh();
  return { ok: true };
}

/** Puts an account that stayed unused after its reminder on the deletion list. Needed only when it holds a clinic's entries. */
export async function startInactiveDeletion(customerId: string): Promise<FormState> {
  await requireAdmin();
  const { error } = await (await createClient()).rpc("admin_request_inactive_deletion", { p_customer: customerId });
  if (error) return { message: "This account has changed. Please refresh the page and check it again." };
  refresh();
  return { ok: true };
}

export async function placeHold(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const values = { code: text(form, "code").trim(), reason: text(form, "reason").trim() };
  if (!values.code) return { errors: { code: ["Enter the customer ID"] }, values };
  if (values.reason.length < 10 || values.reason.length > 500) {
    return { errors: { reason: ["Say why the record must be kept, in 10 to 500 characters"] }, values };
  }
  const { error } = await (await createClient()).rpc("admin_place_hold", { p_customer_code: values.code, p_reason: values.reason });
  if (error) {
    if (/not found/.test(error.message)) return { errors: { code: ["No customer has this ID"] }, values };
    if (/already has/.test(error.message)) return { errors: { code: ["This customer is already on hold"] }, values };
    return { ...FAILED, values };
  }
  refresh();
  return { ok: true, message: "The hold is active. This account can't be deleted until you release it." };
}

export async function releaseHold(holdId: string): Promise<FormState> {
  await requireAdmin();
  const { error } = await (await createClient()).rpc("admin_release_hold", { p_hold: holdId });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}
