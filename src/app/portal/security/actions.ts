"use server";

import { refresh } from "next/cache";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { passwordSchema, type FormState } from "@/lib/validation";

export type Enrollment = { factorId: string; qr: string; secret: string } | { error: string };

export async function startTotpEnrollment(): Promise<Enrollment> {
  await requireCustomer();
  const supabase = await createClient();
  // Clear any set-up that was started and never finished.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "AEVORO",
    friendlyName: "Authenticator app",
  });
  if (error || !data) return { error: "We couldn't start the set-up. Please try again." };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmTotpEnrollment(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const factorId = String(form.get("factorId") ?? "");
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { errors: { code: ["Enter the 6-digit code from your authenticator app"] } };
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { errors: { code: ["That code didn't work. Check the time on your phone and try again."] } };
  refresh();
  return { ok: true, message: "Two-step sign-in is on. You'll need a code from your app each time you sign in." };
}

export async function removeTotp(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId: String(form.get("factorId") ?? "") });
  if (error) return { message: "We couldn't turn off two-step sign-in. Sign out, sign in again and retry." };
  refresh();
  return { ok: true, message: "Two-step sign-in is off." };
}

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const parsed = passwordSchema.safeParse(form.get("password"));
  if (!parsed.success) return { errors: { password: parsed.error.issues.map((i) => i.message) } };
  if (form.get("confirm") !== parsed.data) return { errors: { confirm: ["The two passwords don't match"] } };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) {
    if (error.code === "same_password") return { errors: { password: ["Choose a password you haven't used here before"] } };
    if (error.code === "reauthentication_needed")
      return { message: "For your safety, please sign out and sign in again, then change your password." };
    return { message: "We couldn't change your password. Please try again." };
  }
  return { ok: true, message: "Your password has been changed." };
}
