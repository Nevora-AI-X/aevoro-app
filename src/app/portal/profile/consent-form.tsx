"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { updateConsents } from "./actions";

export type ConsentState = { privacy_notice: boolean; image_processing: boolean; report_storage: boolean; health_information: boolean; clinic_sharing: boolean; marketing: boolean };

const CHOICES = [
  {
    key: "image_processing",
    title: "Photo processing",
    body: "Lets AEVORO analyse the face photos you take for each skin analysis, with an AI model run by Anthropic in the United States. If you turn this off, you can't start a new analysis. Your saved reports stay.",
  },
  {
    key: "health_information",
    title: "Health answers",
    body: "Lets AEVORO keep the health answers you choose to give after an analysis (allergies, hormonal changes, pregnancy, skin medicines) and show them to your linked clinic. If you turn this off, the health answers you gave are deleted straight away and can't be brought back.",
  },
  {
    key: "clinic_sharing",
    title: "Share with my clinic",
    body: "Lets professionals at the clinic you visit see your profile, photos, reports and answers to advise you.",
  },
  {
    key: "marketing",
    title: "News and offers",
    body: "Occasional emails about AEVORO products. You can turn this off at any time.",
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
            <input type="hidden" name={`was:${c.key}`} value={consents[c.key] ? "on" : ""} />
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
        The privacy notice, report storage and overseas transfer are needed to keep your skin record. To withdraw them, ask us to delete your
        account below. AEVORO does not use your photos to train AI.
      </p>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Save choices"}
      </Button>
    </form>
  );
}
