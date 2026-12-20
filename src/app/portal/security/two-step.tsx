"use client";

import { useActionState, useState, useTransition } from "react";
import { Alert, Button, Field } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { confirmTotpEnrollment, removeTotp, startTotpEnrollment, type Enrollment } from "./actions";

export function TwoStepSetup({
  start = startTotpEnrollment,
  confirm = confirmTotpEnrollment,
}: {
  start?: () => Promise<Enrollment>;
  confirm?: (prev: FormState, form: FormData) => Promise<FormState>;
}) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [starting, startTransition] = useTransition();
  const [state, action, pending] = useActionState<FormState, FormData>(confirm, {});

  if (state.ok) return <Alert tone="success">{state.message}</Alert>;

  if (!enrollment || "error" in enrollment) {
    return (
      <div className="space-y-4">
        {enrollment && "error" in enrollment && <Alert tone="error">{enrollment.error}</Alert>}
        <Button type="button" disabled={starting} onClick={() => startTransition(async () => setEnrollment(await start()))}>
          {starting ? "Preparing…" : "Set up two-step sign-in"}
        </Button>
      </div>
    );
  }

  return (
    <form action={action} noValidate className="space-y-5">
      <input type="hidden" name="factorId" value={enrollment.factorId} />
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        <li>Open an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</li>
        <li>Scan this QR code, or type the set-up key.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- the QR code is a one-time data URL */}
        <img src={enrollment.qr} alt="QR code for your authenticator app" width={176} height={176} className="rounded-[var(--radius-sm)] border border-line bg-white p-2" />
        <div className="min-w-0">
          <p className="text-sm text-muted">Set-up key</p>
          <p className="data mt-1 break-all">{enrollment.secret}</p>
        </div>
      </div>
      <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required errors={state.errors?.code} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Turn on"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setEnrollment(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function TwoStepRemove({ factorId }: { factorId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(removeTotp, {});
  return (
    <form action={action} className="space-y-3">
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      <input type="hidden" name="factorId" value={factorId} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Turning off…" : "Turn off two-step sign-in"}
      </Button>
    </form>
  );
}
