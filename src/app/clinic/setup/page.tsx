import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { TwoStepSetup } from "@/app/portal/security/two-step";
import { requireStaff } from "@/lib/auth";
import { confirmStaffTotp, startStaffTotp } from "./actions";

export const metadata: Metadata = { title: "Clinic sign-in" };

async function SetupContent() {
  const { accessOn, twoStepDone } = await requireStaff({ setup: true });
  if (!accessOn) {
    return (
      <Alert tone="error">
        Your access to the clinic area is switched off, so client records can&apos;t be opened. Please contact AEVORO.
      </Alert>
    );
  }
  if (twoStepDone) redirect("/clinic");
  return (
    <Card className="max-w-2xl space-y-5">
      <p>
        Clinic accounts open client records, so two-step sign-in is required. You&apos;ll enter a code from an
        authenticator app each time you sign in.
      </p>
      <TwoStepSetup start={startStaffTotp} confirm={confirmStaffTotp} />
    </Card>
  );
}

export default function StaffSetupPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Clinic account</Eyebrow>
        <PageTitle>Your clinic sign-in</PageTitle>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <SetupContent />
      </Suspense>
    </div>
  );
}
