"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import { SHARING, sharingWording } from "@/lib/notice";
import { changeClinic, type ClinicState } from "./actions";

export type LinkedClinic = { name: string; code: string; shared: string[] };

/** Nothing optional is ticked for a clinic the customer hasn't shared with yet. */
function SharingChoices({ clinic, shared, pending }: { clinic: { name: string; code: string }; shared: string[] | null; pending: boolean }) {
  const [chosen, setChosen] = useState<string[]>(shared ?? ["profile"]);
  const has = (key: string) => chosen.includes(key);
  const toggle = (key: string, on: boolean) =>
    setChosen((c) => {
      const next = on ? [...c, key] : c.filter((k) => k !== key);
      // Original photos and earlier results only make sense together with results.
      return key === "reports" && !on ? next.filter((k) => k !== "photos") : next;
    });
  return (
    <>
      <input type="hidden" name="code" value={clinic.code} />
      <fieldset className="space-y-2">
        <legend className="pb-2 font-medium">What {clinic.name} can see</legend>
        {SHARING.map((s) => {
          const fixed = s.key === "profile";
          const blocked = s.key === "photos" && !has("reports");
          return (
            <label key={s.key} className="flex cursor-pointer gap-3 rounded-[var(--radius-sm)] border border-line bg-white p-3 has-[:checked]:border-action has-[:disabled]:cursor-default">
              <input
                type="checkbox"
                name="share"
                value={s.key}
                checked={has(s.key)}
                disabled={fixed || blocked}
                onChange={(e) => toggle(s.key, e.target.checked)}
                className="mt-1 size-4 shrink-0 accent-[#0B66D0]"
              />
              <span className="text-sm">
                <span className="block font-medium">{s.title}</span>
                <span className="block text-muted">{s.body}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <p className="rounded-[var(--radius-sm)] bg-surface p-4 text-sm leading-relaxed">{sharingWording(clinic.name, chosen)}</p>
      <Button type="submit" name="intent" value="share" disabled={pending}>
        {pending ? "Saving…" : shared ? "Save what is shared" : `I agree, share with ${clinic.name}`}
      </Button>
    </>
  );
}

export function ClinicSharing({ linked }: { linked: LinkedClinic | null }) {
  // One action for every step, so the message always belongs to the last thing done.
  const [state, action, pending] = useActionState<ClinicState, FormData>(changeClinic, {});
  return (
    <div className="space-y-4">
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      {linked ? (
        <>
          <p>
            Sharing with <strong className="font-medium">{linked.name}</strong> is on.
          </p>
          <form action={action} className="space-y-4">
            <SharingChoices key={linked.shared.join()} clinic={linked} shared={linked.shared} pending={pending} />
          </form>
          <form action={action} className="space-y-3 border-t border-line pt-4">
            <p className="text-sm text-muted">
              Stopping ends the clinic&apos;s access through AEVORO at once. Copies it already downloaded and its own
              treatment records stay with the clinic, so ask the clinic about those.
            </p>
            <Button type="submit" name="intent" value="unlink" variant="secondary" disabled={pending}>
              {pending ? "Stopping…" : `Stop sharing with ${linked.name}`}
            </Button>
          </form>
        </>
      ) : (
        <>
          <p>No clinic can see your record.</p>
          <form action={action} noValidate className="space-y-4">
            <p className="text-sm text-muted">
              Your clinic gives you a short code. Before anything is shared, you see the clinic&apos;s name and choose what it can see.
            </p>
            <Field
              label="Clinic code"
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={12}
              defaultValue={state.code ?? ""}
              errors={state.errors?.code}
            />
            <Button type="submit" name="intent" value="find" variant="secondary" disabled={pending}>
              {pending ? "Looking…" : "Find my clinic"}
            </Button>
          </form>
          {state.found && (
            <form action={action} className="space-y-4 border-t border-line pt-4">
              <SharingChoices key={state.found.code} clinic={state.found} shared={null} pending={pending} />
            </form>
          )}
        </>
      )}
    </div>
  );
}
