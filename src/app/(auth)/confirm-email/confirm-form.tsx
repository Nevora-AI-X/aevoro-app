"use client";

import { useActionState } from "react";
import { Alert, Button, Card, Field } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { resendConfirmation } from "../actions";

export function ConfirmForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(resendConfirmation, {});
  return (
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
          {pending ? "Sending…" : "Send a new link"}
        </Button>
      </form>
    </Card>
  );
}
