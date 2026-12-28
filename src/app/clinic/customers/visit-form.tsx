"use client";

import { useActionState } from "react";
import { Alert, Button, Field, FieldError, SelectField, TextArea } from "@/components/ui";
import { TREATMENT_AREAS } from "@/lib/treatments";
import type { FormState } from "@/lib/validation";

export function VisitForm({
  action,
  treatments,
  now,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  treatments: { value: string; label: string }[];
  /** The current date and time in the clinic's time zone, for the date field. */
  now: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const v = (state.values ?? {}) as { treatmentType?: string; performedAt?: string; areas?: string[]; notes?: string };
  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.message && <Alert tone="error">{state.message}</Alert>}
      {/* Remount after a failed save so the fields show what was entered. */}
      <div key={JSON.stringify(v)} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField
            label="Treatment"
            name="treatmentType"
            options={treatments}
            placeholder="Choose the treatment"
            defaultValue={v.treatmentType ?? (treatments.length === 1 ? treatments[0].value : "")}
            errors={state.errors?.treatmentType}
            required
          />
          <Field
            label="Date and time of the visit"
            name="performedAt"
            type="datetime-local"
            defaultValue={v.performedAt ?? now}
            max={now}
            errors={state.errors?.performedAt}
            required
          />
        </div>
        <fieldset aria-describedby={state.errors?.areas?.length ? "areas-error" : undefined}>
          <legend className="text-sm font-medium">
            Areas treated <span className="font-normal text-muted">(optional)</span>
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {TREATMENT_AREAS.map((a) => (
              <label
                key={a.value}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-control bg-white px-4 text-sm has-[:checked]:border-action has-[:checked]:bg-action/5"
              >
                <input type="checkbox" name="areas" value={a.value} defaultChecked={v.areas?.includes(a.value)} className="size-4 accent-[#0B66D0]" />
                {a.label}
              </label>
            ))}
          </div>
          <FieldError errors={state.errors?.areas} id="areas-error" />
        </fieldset>
        <TextArea
          label="Notes"
          name="notes"
          optional
          maxLength={2000}
          defaultValue={v.notes ?? ""}
          errors={state.errors?.notes}
          placeholder="What was done, how the client found it, anything to remember next time"
        />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save visit"}
      </Button>
      <p className="text-sm text-muted">
        Visits are numbered for each treatment (session 1, 2 and so on) and can&apos;t be edited later. If something is
        wrong, mark the visit as entered in error and record it again.
      </p>
    </form>
  );
}
