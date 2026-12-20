"use client";

import { useActionState } from "react";
import { Alert, Button, Card, Eyebrow, Field, PageTitle } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { setNewPassword } from "../actions";

export default function ResetPasswordPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(setNewPassword, {});
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Password reset</Eyebrow>
        <PageTitle>Choose a new password</PageTitle>
      </div>
      <Card>
        <form action={action} className="space-y-5" noValidate>
          {state.message && <Alert tone="error">{state.message}</Alert>}
          <Field
            label="New password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            hint="At least 10 characters, with an uppercase letter, a lowercase letter and a number."
            errors={state.errors?.password}
          />
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Saving…" : "Save new password"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
