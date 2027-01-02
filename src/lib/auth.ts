import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient, lostRequestSince } from "./supabase/client";

/** Verified claims of the signed-in user, or null. Uses getClaims(), never getSession(). The database checks again on every request. */
export async function getClaims() {
  const supabase = createClient();
  const { data, error } = await supabase.auth.getClaims();
  // A weak connection is not the same as being signed out.
  if (error && isAuthRetryableFetchError(error)) throw error;
  return data?.claims ?? null;
}

/** This page's own address, to come back to after signing in. */
const here = () => encodeURIComponent(location.pathname + location.search);

export async function requireUser() {
  const claims = await getClaims();
  if (!claims) redirect(`/login?next=${here()}`);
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
  const started = Date.now();
  const supabase = createClient();
  const [{ data: customer }, { data: profile }] = await Promise.all([
    supabase.from("customers").select("id, customer_code, status, created_at").eq("id", user.id).maybeSingle(),
    supabase.from("current_profiles").select("*").eq("customer_id", user.id).maybeSingle(),
  ]);
  // Without this, a lost connection would look like an account without a profile.
  if (lostRequestSince(started)) throw new Error("The connection was lost while loading");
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
  const started = Date.now();
  const supabase = createClient();
  const { data } = await supabase
    .from("clinic_users")
    .select("id, role, clinic_id, full_name, active")
    .eq("id", userId)
    .maybeSingle();
  if (lostRequestSince(started)) throw new Error("The connection was lost while loading");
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
  const supabase = createClient();
  let clinicName: string | null = null;
  let clinicOn = true;
  if (staff.clinic_id) {
    const { data } = await supabase.from("clinics").select("name, active").eq("id", staff.clinic_id).maybeSingle();
    clinicName = data?.name ?? null;
    clinicOn = data?.active ?? false;
  }
  // The database refuses switched-off staff anyway; this sends them to a page that says why.
  const accessOn = staff.active && (clinicOn || staff.role === "super_admin");
  if (!accessOn && !setup) redirect("/clinic/setup");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") {
    if (aal?.nextLevel === "aal2") redirect(`/login/verify?next=${staff.role === "super_admin" ? "/admin" : "/clinic"}`);
    if (!setup) redirect("/clinic/setup");
  }
  return { user, staff, clinicName, accessOn, twoStepDone: aal?.currentLevel === "aal2" };
}

/** For the admin area: AEVORO's own administrator, with two-step sign-in. Everyone else goes back to their area. */
export async function requireAdmin() {
  const result = await requireStaff();
  if (result.staff.role !== "super_admin") redirect("/clinic");
  return result;
}

/** If the account has two-factor sign-in, the session must have passed it. */
export async function requireCompletedSignIn() {
  const supabase = createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data && data.nextLevel === "aal2" && data.currentLevel !== "aal2") redirect(`/login/verify?next=${here()}`);
}
