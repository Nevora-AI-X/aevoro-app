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
  if (!result.customer || !result.profile) {
    // Staff accounts have their own area and can never register as customers.
    if (await getStaffRow(result.user.id)) redirect("/clinic");
    redirect("/register");
  }
  return result as { user: typeof result.user; customer: Customer; profile: Profile };
}

export type Staff = {
  id: string;
  role: "super_admin" | "clinic_professional";
  clinic_id: string | null;
  full_name: string;
  active: boolean;
};

/** The signed-in person's own staff record, if they are staff. Row-level security shows only their own. */
async function getStaffRow(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("clinic_users")
    .select("id, role, clinic_id, full_name, active")
    .eq("id", userId)
    .maybeSingle();
  return data as Staff | null;
}

/**
 * For clinic pages: a staff account that has passed two-step sign-in. Two-step sign-in is
 * required for staff, so an account without it is sent to set it up first.
 */
export async function requireStaff({ setup = false }: { setup?: boolean } = {}) {
  const user = await requireUser();
  const staff = await getStaffRow(user.id);
  if (!staff) redirect("/portal");
  if (!staff.active && !setup) redirect("/clinic/setup");
  const supabase = await createClient();
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") {
    if (aal?.nextLevel === "aal2") redirect("/login/verify?next=/clinic");
    if (!setup) redirect("/clinic/setup");
  }
  let clinicName: string | null = null;
  if (staff.clinic_id) {
    const { data } = await supabase.from("clinics").select("name").eq("id", staff.clinic_id).maybeSingle();
    clinicName = data?.name ?? null;
  }
  return { user, staff, clinicName, twoStepDone: aal?.currentLevel === "aal2" };
}

/** If the account has two-factor sign-in, the session must have passed it. */
export async function requireCompletedSignIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data && data.nextLevel === "aal2" && data.currentLevel !== "aal2") redirect("/login/verify");
}
