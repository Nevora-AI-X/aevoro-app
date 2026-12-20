import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { PasswordForm } from "./password-form";
import { TwoStepRemove, TwoStepSetup } from "./two-step";

export const metadata: Metadata = { title: "Security" };

async function SecurityContent() {
  const { user } = await requireCustomer();
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp?.find((f) => f.status === "verified");

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Account security</Eyebrow>
        <PageTitle>Security</PageTitle>
        <p className="text-muted">Signed in as {user.email}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Two-step sign-in</h2>
          <p className="text-muted">
            Adds a 6-digit code from an authenticator app each time you sign in, so your skin record stays safe even if
            someone learns your password.
          </p>
          {totp ? (
            <>
              <p className="text-sm">
                <span className="font-medium text-success">On</span>
                <span className="text-muted"> since {formatDate(totp.created_at)}</span>
              </p>
              <TwoStepRemove factorId={totp.id} />
            </>
          ) : (
            <TwoStepSetup />
          )}
        </Card>
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Password</h2>
          <PasswordForm />
        </Card>
      </div>
    </div>
  );
}

export default function SecurityPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <SecurityContent />
    </Suspense>
  );
}
