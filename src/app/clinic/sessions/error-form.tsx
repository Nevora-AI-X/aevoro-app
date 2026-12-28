"use client";

import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import type { FormState } from "@/lib/validation";

export function ErrorForm({ action }: { action: (prev: FormState, form: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  if (state.ok) return <Alert tone="success">{state.message}</Alert>;
  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.message && <Alert tone="error">{state.message}</Alert>}
      <Field label="Why is this visit wrong?" name="reason" maxLength={500} errors={state.errors?.reason} required />
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Saving…" : "Mark as entered in error"}
      </Button>
    </form>
  );
}
