import { redirect } from "next/navigation";
import { callFunction } from "@/lib/server-functions";
import { createClient } from "@/lib/supabase/client";
import { passwordSchema, type FormState } from "@/lib/validation";

const FAILED = "We couldn't create your account. Please try again.";
const MESSAGES: Record<string, string> = {
  gone: "This link is no longer valid. Please ask AEVORO for a new one.",
  email_exists: "This email already has an AEVORO account. Please ask AEVORO for a link with a different email.",
};

/** Creates the invited professional's sign-in with the password they chose, then starts two-step set-up. */
export async function joinClinic(token: string, email: string, _prev: FormState, form: FormData): Promise<FormState> {
  const password = passwordSchema.safeParse(form.get("password"));
  if (!password.success) return { errors: { password: password.error.issues.map((i) => i.message) } };
  if (form.get("confirm") !== password.data) return { errors: { confirm: ["The two passwords don't match"] } };

  const res = await callFunction("account", { action: "join", token, password: password.data }).catch(() => null);
  if (!res?.ok) {
    const { error } = ((await res?.json().catch(() => null)) ?? {}) as { error?: string };
    return { message: MESSAGES[error ?? ""] ?? FAILED };
  }
  const { error } = await createClient().auth.signInWithPassword({ email, password: password.data });
  redirect(error ? "/login?next=/clinic" : "/clinic/setup");
}
