import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Two-factor check" };

export default function VerifyPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Two-factor sign-in</Eyebrow>
        <PageTitle>Enter your 6-digit code</PageTitle>
        <p className="text-muted">Open your authenticator app and enter the code shown for AEVORA.</p>
      </div>
      <Card>
        <Suspense>
          <VerifyForm />
        </Suspense>
      </Card>
    </div>
  );
}
