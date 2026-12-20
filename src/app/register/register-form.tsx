"use client";

import { useActionState } from "react";
import { RegistrationConsents } from "@/components/consents";
import { ProfileFields } from "@/components/profile/profile-fields";
import { Alert, Button, Card } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { completeRegistration } from "./actions";

export function RegisterForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(completeRegistration, {});
  const hasErrors = Boolean(state.errors && Object.keys(state.errors).length);
  return (
    <form action={action} noValidate>
      <Card className="space-y-10">
        {state.message && <Alert tone="error">{state.message}</Alert>}
        {hasErrors && <Alert tone="error">Please check the highlighted fields.</Alert>}
        {/* Remount after each try so dropdowns show what was entered (React only applies a select's default on mount). */}
        <div key={JSON.stringify(state.values ?? {})} className="space-y-10">
          <ProfileFields email={email} defaults={state.values as never} errors={state.errors} />
          <RegistrationConsents errors={state.errors} values={state.values} />
        </div>
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Creating your record…" : "Create my skin record"}
        </Button>
      </Card>
    </form>
  );
}
