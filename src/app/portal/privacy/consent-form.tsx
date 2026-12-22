"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import { CONSENTS } from "@/lib/notice";
import type { FormState } from "@/lib/validation";
import { updateConsents } from "./actions";
import { CHANGEABLE, type Changeable } from "./choices";

export function ConsentForm({ consents }: { consents: Partial<Record<Changeable, boolean>> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateConsents, {});
  return (
    <form action={action} className="space-y-5">
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      {/* Remount the boxes when saved choices change, so they show what is stored. */}
      <ul key={JSON.stringify(consents)} className="space-y-3">
        {CHANGEABLE.map((key) => (
          <li key={key}>
            <input type="hidden" name={`was:${key}`} value={consents[key] ? "on" : ""} />
            <label className="flex cursor-pointer gap-4 rounded-[var(--radius-md)] border border-line bg-white p-4 has-[:checked]:border-action">
              <input type="checkbox" name={key} defaultChecked={consents[key] === true} className="mt-1 size-5 shrink-0 accent-[#0B66D0]" />
              <span>
                <span className="block font-medium">{CONSENTS[key].title}</span>
                <span className="mt-1 block text-sm leading-relaxed">{CONSENTS[key].wording}</span>
                <span className="mt-1 block text-sm text-muted">If you switch this off: {CONSENTS[key].withdrawn}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        {CONSENTS.overseas_transfer.title}: {CONSENTS.overseas_transfer.withdrawn}
      </p>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Save choices"}
      </Button>
    </form>
  );
}
