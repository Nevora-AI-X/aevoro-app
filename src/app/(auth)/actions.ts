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
    if (error.code === "signup_disabled") {
      return { message: "New accounts are closed for now. If you already have an account, sign in.", values: { email: parsed.data.email } };
    }
    // Do not reveal whether an email is already registered.
    if (!/already registered|already been registered/i.test(error.message)) {
      return { message: "We couldn't create your account. Please try again.", values: { email: parsed.data.email } };
    }
  }
  // Projects that don't ask new users to confirm their email sign them in straight away.
  if (data.session) redirect("/register");
  redirect("/check-email");
}

/** Sends the confirmation email again. The answer is the same whether or not the address has an account. */
export async function resendConfirmation(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  const parsed = loginSchema.shape.email.safeParse(email);
  if (!parsed.success) return { errors: { email: ["Enter a valid email address"] }, values: { email } };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data,
    options: { emailRedirectTo: `${await origin()}/auth/callback?next=/register` },
  });
  if (error) console.error("Confirmation email not sent:", error.code ?? error.name, error.status);
  return { ok: true, message: "If that email has an account waiting to be confirmed, a new link is on its way. It works once, for 1 hour. Check your spam folder too." };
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
        ? "Please confirm your email first, with the link we sent you."
        : "That email and password don't match. Please try again.",
      values: { email: parsed.data.email, unconfirmed },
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
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await origin()}/auth/callback?next=/reset-password`,
  });
  // Failures (email service down, too many requests) happen only for real accounts, so telling the
  // visitor would reveal who has one. They go to the server log, without the address.
  if (error) console.error("Password reset email not sent:", error.code ?? error.name, error.status);
  // Same answer whether or not the address has an account.
  return {
    ok: true,
    message:
      "If that email has an AEVORO account, a reset link is on its way. It works for 1 hour. No email after a few minutes? Check your spam folder.",
  };
}

export type ResetState = FormState & {
  /** The emailed link has been used and this browser is signed in from it. */
  verified?: boolean;
  /** The account has two-step sign-in, so a code is needed as well. */
  needsCode?: boolean;
  expired?: boolean;
};

/**
 * Saves a new password from an emailed link. The link is used up only here, when the form is sent, so
 * mail scanners and message previews that open it can't spend it, and it works in any browser.
 */
export async function setNewPassword(prev: ResetState, form: FormData): Promise<ResetState> {
  let { verified, needsCode } = prev;
  const parsed = passwordSchema.safeParse(form.get("password"));
  if (!parsed.success) return { verified, needsCode, errors: { password: parsed.error.issues.map((i) => i.message) } };
  if (form.get("confirm") !== parsed.data) {
    return { verified, needsCode, errors: { confirm: ["The two passwords don't match"] } };
  }

  const supabase = await createClient();
  const tokenHash = String(form.get("token_hash") ?? "");
  if (tokenHash && !verified) {
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (error) return { expired: true };
    verified = true;
  }

  // An emailed link alone must not get past two-step sign-in.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    if (!needsCode) return { verified, needsCode: true };
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) {
      return { verified, needsCode, errors: { code: ["Enter the 6-digit code from your authenticator app"] } };
    }
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp?.find((f) => f.status === "verified");
    if (!factor) return { expired: true };
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) {
      return {
        verified,
        needsCode,
        errors: { code: ["That code didn't work. Check the time on your phone and try again."] },
      };
    }
    needsCode = false;
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error?.code === "same_password") {
    return { verified, needsCode, errors: { password: ["Choose a password you haven't used here before"] } };
  }
  if (error) return { expired: true };
  // Whoever knew the old password is signed out everywhere else.
  await supabase.auth.signOut({ scope: "others" });
  redirect("/portal?password=updated");
}
