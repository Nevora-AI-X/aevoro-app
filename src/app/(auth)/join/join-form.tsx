"use client";

import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { joinClinic } from "./actions";

export function JoinForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(joinClinic.bind(null, token, email), {});
  return (
    <form action={action} noValidate className="space-y-5">
      {state.message && <Alert tone="error">{state.message}</Alert>}
      <Field label="Email" name="email" type="email" autoComplete="username" readOnly value={email} hint="You'll sign in with this email." />
      <Field
        label="Choose a password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 10 characters, with an uppercase letter, a lowercase letter and a number."
        errors={state.errors?.password}
      />
      <Field label="Type the password again" name="confirm" type="password" autoComplete="new-password" required errors={state.errors?.confirm} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Creating…" : "Create professional account"}
      </Button>
    </form>
  );
}
