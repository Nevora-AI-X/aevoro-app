"use client";

import { useActionState } from "react";
import { ProfileFields, type ProfileDefaults } from "@/components/profile/profile-fields";
import { Alert, Button } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { updateProfile } from "./actions";

export function ProfileForm({ email, defaults }: { email: string; defaults: ProfileDefaults }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateProfile, {});
  const hasErrors = Boolean(state.errors && Object.keys(state.errors).length);
  return (
    <form action={action} noValidate className="space-y-8">
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      {hasErrors && <Alert tone="error">Please check the highlighted fields.</Alert>}
      <ProfileFields
        key={JSON.stringify(state.ok || !state.values ? defaults : state.values)}
        email={email}
        defaults={state.ok || !state.values ? defaults : (state.values as ProfileDefaults)}
        errors={state.errors}
      />
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}
