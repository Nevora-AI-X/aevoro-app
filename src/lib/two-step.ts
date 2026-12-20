import "server-only";
import { createClient } from "./supabase/server";

export type Enrollment = { factorId: string; qr: string; secret: string } | { error: string };

/** Starts authenticator-app set-up for the signed-in account, clearing any unfinished set-up first. */
export async function beginTotp(): Promise<Enrollment> {
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "AEVORA",
    friendlyName: "Authenticator app",
  });
  if (error || !data) return { error: "We couldn't start the set-up. Please try again." };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Checks the first code from the app. On success the session also passes two-step sign-in. */
export async function finishTotp(form: FormData): Promise<{ errors?: { code: string[] } }> {
  const factorId = String(form.get("factorId") ?? "");
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { errors: { code: ["Enter the 6-digit code from your authenticator app"] } };
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { errors: { code: ["That code didn't work. Check the time on your phone and try again."] } };
  return {};
}
