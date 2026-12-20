import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

/** Verified claims of the signed-in user, or null. Uses getClaims(), never getSession(). */
export async function getClaims() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ?? null;
}

export async function requireUser() {
  const claims = await getClaims();
  if (!claims) redirect("/login");
  return { id: claims.sub, email: (claims.email as string | undefined) ?? "", aal: claims.aal as string };
}

export type Customer = {
  id: string;
  customer_code: string;
  status: string;
  created_at: string;
};

export type Profile = {
  id: string;
  version: number;
  full_name: string;
  age_years: number;
  gender: string | null;
  email: string;
  mobile: string;
  country: string;
  skin_type: string | null;
  main_concerns: string[];
  skincare_routine: string | null;
  sensitivities: string | null;
  previous_treatments: string | null;
  notes: string | null;
  created_at: string;
};

/** The signed-in customer's record and current profile. Row-level security scopes both. */
export async function getCustomer() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: customer }, { data: profile }] = await Promise.all([
    supabase.from("customers").select("id, customer_code, status, created_at").eq("id", user.id).maybeSingle(),
    supabase.from("current_profiles").select("*").eq("customer_id", user.id).maybeSingle(),
  ]);
  return { user, customer: customer as Customer | null, profile: profile as Profile | null };
}

/** For portal pages: signed in AND registered, otherwise send to the right step. */
export async function requireCustomer() {
  await requireCompletedSignIn();
  const result = await getCustomer();
  if (!result.customer || !result.profile) redirect("/register");
  return result as { user: typeof result.user; customer: Customer; profile: Profile };
}

/** If the account has two-factor sign-in, the session must have passed it. */
export async function requireCompletedSignIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data && data.nextLevel === "aal2" && data.currentLevel !== "aal2") redirect("/login/verify");
}
