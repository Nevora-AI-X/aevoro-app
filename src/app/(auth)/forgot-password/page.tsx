"use client";

import { useActionState } from "react";
import { Alert, Button, Card, Eyebrow, Field, PageTitle } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { sendPasswordReset } from "../actions";

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(sendPasswordReset, {});
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Password reset</Eyebrow>
        <PageTitle>Reset your password</PageTitle>
      </div>
      <Card>
        <form action={action} className="space-y-5" noValidate>
          {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={(state.values?.email as string) ?? ""}
            errors={state.errors?.email}
          />
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
