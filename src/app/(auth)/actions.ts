"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, loginSchema, passwordSchema, safeNext, signupSchema, type FormState } from "@/lib/validation";

async function origin() {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

export async function signUp(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error), values: { email: form.get("email") } };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: `${await origin()}/auth/callback?next=/register` },
  });
  if (error) {
    // Do not reveal whether an email is already registered.
    if (!/already registered|already been registered/i.test(error.message)) {
      return { message: "We couldn't create your account. Please try again.", values: { email: parsed.data.email } };
    }
  }
  // Projects that don't ask new users to confirm their email sign them in straight away.
  if (data.session) redirect("/register");
  redirect("/check-email");
}

export async function signIn(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error), values: { email: form.get("email") } };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    const unconfirmed = /not confirmed/i.test(error.message);
    return {
      message: unconfirmed
        ? "Please confirm your email first. Check your inbox for the link we sent."
        : "That email and password don't match. Please try again.",
      values: { email: parsed.data.email },
    };
  }
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const next = safeNext(form.get("next"));
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    redirect(`/login/verify?next=${encodeURIComponent(next)}`);
  }
  redirect(next);
}

export async function verifyTotp(_prev: FormState, form: FormData): Promise<FormState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { errors: { code: ["Enter the 6-digit code from your authenticator app"] } };
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp?.find((f) => f.status === "verified");
  if (!factor) redirect("/portal");
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) return { errors: { code: ["That code didn't work. Check the time on your phone and try again."] } };
  redirect(safeNext(form.get("next")));
}

export async function sendPasswordReset(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  const parsed = loginSchema.shape.email.safeParse(email);
  if (!parsed.success) return { errors: { email: ["Enter a valid email address"] }, values: { email } };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await origin()}/auth/callback?next=/reset-password`,
  });
  // Same answer whether or not the address has an account.
  return { ok: true, message: "If that email has an AEVORO account, a reset link is on its way." };
}

export async function setNewPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = passwordSchema.safeParse(form.get("password"));
  if (!parsed.success) return { errors: { password: parsed.error.issues.map((i) => i.message) } };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { message: "We couldn't update your password. The link may have expired; request a new one." };
  redirect("/portal?password=updated");
}
