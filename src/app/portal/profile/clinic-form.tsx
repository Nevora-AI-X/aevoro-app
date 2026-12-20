"use client";

import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { changeClinic } from "./actions";

export function ClinicLink({ clinic, sharing }: { clinic: string | null; sharing: boolean }) {
  // One action for both, so the message always belongs to the last thing done.
  const [state, action, pending] = useActionState<FormState, FormData>(changeClinic, {});

  return (
    <div className="space-y-4">
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      {clinic ? (
        <>
          <p>
            Linked to <strong className="font-medium">{clinic}</strong>.{" "}
            {sharing
              ? "Its professionals can see your profile, skin analyses and treatment record, and record your treatments."
              : "Clinic sharing is off, so the clinic can't see your record."}
          </p>
          <form action={action}>
            <input type="hidden" name="intent" value="unlink" />
            <Button type="submit" variant="secondary" disabled={pending}>
              {pending ? "Stopping…" : "Stop sharing with this clinic"}
            </Button>
          </form>
        </>
      ) : (
        <form action={action} noValidate className="space-y-4">
          <p className="text-sm text-muted">
            Your clinic gives you a short code. Linking lets its professionals see your profile, skin analyses and
            treatment record, take photos before and after your treatments, and record each treatment. You can stop
            sharing at any time.
          </p>
          <Field
            label="Clinic code"
            name="code"
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={12}
            defaultValue={state.ok ? "" : ((state.values?.code as string | undefined) ?? "")}
            errors={state.errors?.code}
          />
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? "Linking…" : "Link my clinic"}
          </Button>
        </form>
      )}
    </div>
  );
}
