"use client";

import { useActionState } from "react";
import { Alert, Button, FieldError, TextArea } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { requestAccountDeletion } from "./actions";

export function DeletionForm({ days }: { days: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(requestAccountDeletion, {});
  if (state.ok) return <Alert tone="success">{state.message}</Alert>;
  return (
    <form action={action} noValidate className="space-y-5">
      {state.message && <Alert tone="error">{state.message}</Alert>}
      <TextArea label="Reason" name="reason" optional maxLength={500} errors={state.errors?.reason} />
      <div>
        <label className="flex cursor-pointer gap-3 text-sm">
          <input
            type="checkbox"
            name="confirm"
            aria-invalid={state.errors?.confirm ? true : undefined}
            aria-describedby={state.errors?.confirm ? "confirm-error" : undefined}
            className="mt-0.5 size-5 shrink-0 accent-[#B42318]"
          />
          <span>
            I understand that AEVORA will permanently delete my profile, photos and all skin reports within {days} days,
            and they can&apos;t be recovered.
          </span>
        </label>
        <FieldError errors={state.errors?.confirm} id="confirm-error" />
      </div>
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Sending…" : "Request account deletion"}
      </Button>
    </form>
  );
}
