"use server";

import { refresh } from "next/cache";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { beginTotp, finishTotp, type Enrollment } from "@/lib/two-step";
import { passwordSchema, type FormState } from "@/lib/validation";

export type { Enrollment };

export async function startTotpEnrollment(): Promise<Enrollment> {
  await requireCustomer();
  return beginTotp();
}

export async function confirmTotpEnrollment(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const result = await finishTotp(form);
  if (result.errors) return result;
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
