import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ClinicLink } from "./clinic-form";
import { ConsentForm, type ConsentState } from "./consent-form";
import { DeletionForm } from "./deletion-form";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profile" };

async function ProfileContent() {
  const { customer, profile } = await requireCustomer();
  const supabase = await createClient();
  const [{ data: versions }, { data: consentRows }, { data: deletions }, { data: setting }, { data: link }] = await Promise.all([
    supabase
      .from("customer_profiles")
      .select("version, created_at, full_name, age_years")
      .eq("customer_id", customer.id)
      .order("version", { ascending: false })
      .limit(20),
    supabase.from("current_consents").select("consent_type, granted").eq("customer_id", customer.id),
    supabase
      .from("deletion_requests")
      .select("id, requested_at, status")
      .eq("customer_id", customer.id)
      .eq("scope", "account")
      .in("status", ["requested", "verified"])
      .limit(1),
    supabase.from("retention_settings").select("value").eq("key", "deletion_completion_days").maybeSingle(),
    supabase.from("customers").select("clinic_id, clinics(name)").eq("id", customer.id).maybeSingle(),
  ]);
  const clinic = (link?.clinics as unknown as { name: string } | null)?.name ?? null;

  const consents = Object.fromEntries((consentRows ?? []).map((c) => [c.consent_type, c.granted])) as ConsentState;
  const pendingDeletion = deletions?.[0];
  const days = setting?.value ?? 21;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Customer ID {customer.customer_code}</Eyebrow>
        <PageTitle>Your profile</PageTitle>
        <p className="max-w-2xl text-muted">
          Changes are saved as a new version. Reports you already have keep the name and age from the day they were made.
        </p>
      </div>

      {pendingDeletion && (
        <Alert tone="info">
          You asked us to delete your account on {formatDate(pendingDeletion.requested_at)}. We will finish within {days} days.
          Your clinic can no longer see your record. When it is done, you won&apos;t be able to sign in any more.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <ProfileForm
            email={profile.email}
            defaults={{
              fullName: profile.full_name,
              age: profile.age_years,
              gender: profile.gender,
              mobile: profile.mobile,
              country: profile.country,
              skinType: profile.skin_type,
              mainConcerns: profile.main_concerns,
              skincareRoutine: profile.skincare_routine,
              sensitivities: profile.sensitivities,
              previousTreatments: profile.previous_treatments,
              notes: profile.notes,
            }}
          />
        </Card>

        <div className="space-y-6">
          <Card className="space-y-4">
            <h2 className="font-display text-2xl font-light">Profile history</h2>
            <ol className="space-y-3">
              {(versions ?? []).map((v) => (
                <li key={v.version} className="flex items-baseline justify-between gap-3 text-sm">
                  <span>
                    <span className="font-medium">Version {v.version}</span>
                    {v.version === profile.version && <span className="text-muted"> (current)</span>}
                    <span className="block text-muted">
                      {v.full_name}, age {v.age_years}
                    </span>
                  </span>
                  <span className="data shrink-0 text-muted">{formatDateTime(v.created_at)}</span>
                </li>
              ))}
            </ol>
          </Card>

          <Card id="clinic" className="scroll-mt-24 space-y-4">
            <h2 className="font-display text-2xl font-light">Your clinic</h2>
            <ClinicLink clinic={clinic} sharing={consents.clinic_sharing === true} />
          </Card>

          <Card className="space-y-4">
            <h2 className="font-display text-2xl font-light">Your choices</h2>
            <ConsentForm consents={consents} />
          </Card>
        </div>
      </div>

      <Card className="space-y-4 border-error/30">
        <h2 className="font-display text-2xl font-light">Delete your account</h2>
        <p className="max-w-2xl text-muted">
          You can ask us to delete your AEVORO account and everything in it. We confirm the request is yours, then delete
          your profile, photos, reports and sign-in. A record that a deletion took place, without your personal details, is kept
          for our legal duties.
        </p>
        {pendingDeletion ? (
          <p className="text-sm text-muted">Your request is in progress.</p>
        ) : (
          <DeletionForm days={days} />
        )}
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading your profile…</p>}>
      <ProfileContent />
    </Suspense>
  );
}
