"use client";

import { useActionState } from "react";
import { Alert, Button, Field, TextArea } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { placeHold } from "../actions";

export function HoldForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(placeHold, {});
  const value = (name: string) => (state.ok ? "" : ((state.values?.[name] as string | undefined) ?? ""));
  return (
    <form action={action} noValidate className="space-y-4">
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      <Field label="Customer ID" name="code" autoComplete="off" autoCapitalize="characters" defaultValue={value("code")} errors={state.errors?.code} />
      <TextArea
        label="Why must this record be kept?"
        name="reason"
        rows={3}
        maxLength={500}
        hint="For example a complaint, an investigation or a court order, and who asked for it."
        defaultValue={value("reason")}
        errors={state.errors?.reason}
      />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Place a legal hold"}
      </Button>
    </form>
  );
}
