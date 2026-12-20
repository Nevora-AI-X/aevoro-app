"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { updateConsents } from "./actions";

export type ConsentState = { privacy_notice: boolean; image_processing: boolean; report_storage: boolean; clinic_sharing: boolean; marketing: boolean };

const CHOICES = [
  {
    key: "image_processing",
    title: "Photo processing",
    body: "Lets AEVORA analyse the face photos you take for each skin analysis, with an AI model run for AEVORA by Anthropic. If you turn this off, you can't start a new analysis. Your saved reports stay.",
  },
  {
    key: "clinic_sharing",
    title: "Share with my clinic",
    body: "Lets professionals at the clinic you visit see your reports and photos to advise you.",
  },
  {
    key: "marketing",
    title: "News and offers",
    body: "Occasional emails about AEVORA products. You can turn this off at any time.",
  },
] as const;

export function ConsentForm({ consents }: { consents: ConsentState }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateConsents, {});
  return (
    <form action={action} className="space-y-5">
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      {/* Remount the boxes when saved choices change, so they show what is stored. */}
      <ul key={JSON.stringify(consents)} className="space-y-3">
        {CHOICES.map((c) => (
          <li key={c.key}>
            <label className="flex cursor-pointer gap-4 rounded-[var(--radius-md)] border border-line bg-white p-4 has-[:checked]:border-action">
              <input type="checkbox" name={c.key} defaultChecked={consents[c.key]} className="mt-1 size-5 shrink-0 accent-[#0B66D0]" />
              <span>
                <span className="block font-medium">{c.title}</span>
                <span className="mt-1 block text-sm text-muted">{c.body}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        The privacy notice and report storage are needed to keep your skin record. To withdraw them, ask us to delete your
        account below. AEVORA does not use your photos to train AI.
      </p>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Save choices"}
      </Button>
    </form>
  );
}
