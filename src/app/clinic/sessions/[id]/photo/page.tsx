import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ScanFlow } from "@/components/scan-flow";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { getEngine } from "@/lib/engines";
import { createClient } from "@/lib/supabase/server";
import { sessionLabel, TIMING_LABEL, type Timing } from "@/lib/treatments";
import { submitClinicScan } from "../actions";

export const metadata: Metadata = { title: "Clinic photo" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function PhotoContent({ params, searchParams }: PageProps<"/clinic/sessions/[id]/photo">) {
  const [, { id }, query] = await Promise.all([requireStaff(), params, searchParams]);
  const timing = query.timing === "after" ? "after" : query.timing === "before" ? "before" : null;
  if (!UUID.test(id) || !timing) notFound();
  const supabase = await createClient();
  const { data: visit } = await supabase
    .from("treatment_sessions")
    .select("id, customer_id, session_number, status, treatment_types(name)")
    .eq("id", id)
    .maybeSingle();
  if (!visit) notFound();
  const [{ data: profile }, { data: consent }] = await Promise.all([
    supabase.from("current_profiles").select("full_name, age_years").eq("customer_id", visit.customer_id).maybeSingle(),
    supabase.from("current_consents").select("granted").eq("customer_id", visit.customer_id).eq("consent_type", "image_processing").maybeSingle(),
  ]);
  if (!profile) notFound();
  const name = (visit.treatment_types as unknown as { name: string } | null)?.name ?? "Treatment";

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>
          {sessionLabel(name, visit.session_number)} · {profile.full_name}
        </Eyebrow>
        <PageTitle>{TIMING_LABEL[timing as Timing]} photo</PageTitle>
        <p className="max-w-2xl text-muted">
          The photo becomes a new skin analysis with its own report, linked to this visit. It is stored privately and
          is never used to train AI.
        </p>
      </div>
      {getEngine().isDemo && (
        <Alert tone="demo">
          DEMO DATA. The skin analysis engine is not connected yet, so results are made-up test numbers, not an analysis
          of the client&apos;s skin.
        </Alert>
      )}
      {visit.status !== "active" ? (
        <Alert tone="error">This visit is marked as entered in error, so no photo can be added to it.</Alert>
      ) : consent?.granted !== true ? (
        <Alert tone="error">The client has switched off photo processing, so no photo can be analysed.</Alert>
      ) : (
        <Card>
          <ScanFlow age={profile.age_years} submit={submitClinicScan.bind(null, id, timing)} audience="clinic" />
        </Card>
      )}
      <Link href={`/clinic/sessions/${id}`} className="inline-block text-action underline-offset-4 hover:underline">
        Back to the visit
      </Link>
    </div>
  );
}

export default function ClinicPhotoPage(props: PageProps<"/clinic/sessions/[id]/photo">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <PhotoContent {...props} />
    </Suspense>
  );
}
