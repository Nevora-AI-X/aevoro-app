"use server";

import { redirect } from "next/navigation";
import { hashInviteToken } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { passwordSchema, type FormState } from "@/lib/validation";

const GONE: FormState = { message: "This link is no longer valid. Please ask AEVORO for a new one." };

/** Creates the invited professional's sign-in with the password they chose, then starts two-step set-up. */
export async function joinClinic(token: string, _prev: FormState, form: FormData): Promise<FormState> {
  const password = passwordSchema.safeParse(form.get("password"));
  if (!password.success) return { errors: { password: password.error.issues.map((i) => i.message) } };
  if (form.get("confirm") !== password.data) return { errors: { confirm: ["The two passwords don't match"] } };

  const hash = hashInviteToken(token);
  if (!hash) return GONE;
  const admin = createAdminClient();
  const { data: invite } = await admin.rpc("open_clinic_invite", { p_token_hash: hash }).maybeSingle<{ email: string }>();
  if (!invite) return GONE;

  const { data: created, error } = await admin.auth.admin.createUser({
    email: invite.email,
    password: password.data,
    email_confirm: true,
  });
  if (error || !created.user) {
    return {
      message:
        error?.code === "email_exists"
          ? "This email already has an AEVORO account. Please ask AEVORO for a link with a different email."
          : "We couldn't create your account. Please try again.",
    };
  }
  const { error: refused } = await admin.rpc("accept_clinic_invite", { p_token_hash: hash, p_user: created.user.id });
  if (refused) {
    // The link was used or cancelled in the meantime: leave no half-made account behind.
    await admin.auth.admin.deleteUser(created.user.id);
    return GONE;
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: invite.email, password: password.data });
  redirect(signInError ? "/login?next=/clinic" : "/clinic/setup");
}
