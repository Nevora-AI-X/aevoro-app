"use client";

import { redirect } from "next/navigation";
import { Alert, Card } from "@/components/ui";
import { TwoStepSetup } from "@/app/portal/security/two-step";
import { requireStaff } from "@/lib/auth";
import { confirmStaffTotp, startStaffTotp } from "./actions";
import { live } from "@/components/live";

export const SetupContent = live(async () => {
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
}, "Loading…");
