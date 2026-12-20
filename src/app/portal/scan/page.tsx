import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { getEngine } from "@/lib/engines";
import { createClient } from "@/lib/supabase/server";
import { ScanFlow } from "@/components/scan-flow";
import { submitScan } from "./actions";

export const metadata: Metadata = { title: "New skin analysis" };

async function ScanContent() {
  const { customer, profile } = await requireCustomer();
  const supabase = await createClient();
  const { data: consent } = await supabase
    .from("current_consents")
    .select("granted")
    .eq("customer_id", customer.id)
    .eq("consent_type", "image_processing")
    .maybeSingle();

  if (customer.status !== "active") {
    return <Alert tone="info">Your account is being deleted, so new analyses can&apos;t be started.</Alert>;
  }
  if (consent?.granted !== true) {
    return (
      <Card className="space-y-4">
        <p>Photo processing consent is switched off, so we can&apos;t analyse a photo.</p>
        <Link href="/portal/profile" className="text-action underline-offset-4 hover:underline">
          Turn it on in your profile
        </Link>
      </Card>
    );
  }
  return (
    <Card>
      <ScanFlow age={profile.age_years} submit={submitScan} />
    </Card>
  );
}

export default function ScanPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>New skin analysis</Eyebrow>
        <PageTitle>Take a skin photo</PageTitle>
        <p className="max-w-2xl text-muted">
          Each analysis is saved as a new report and never replaces an older one. Your photo is stored privately and is
          never used to train AI.
        </p>
      </div>
      {getEngine().isDemo && (
        <Alert tone="demo">
          DEMO DATA. The skin analysis engine is not connected yet, so results are made-up test numbers, not an analysis
          of your skin.
        </Alert>
      )}
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <ScanContent />
      </Suspense>
    </div>
  );
}
