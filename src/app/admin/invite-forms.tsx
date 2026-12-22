"use client";

import { useActionState, useState } from "react";
import { Alert, Button, ButtonLink, Field, SelectField } from "@/components/ui";
import { COUNTRIES } from "@/lib/options";
import { addClinic, inviteProfessional, type InviteState } from "./actions";

/** The one-time link, ready to pass on. It can't be shown again after this. */
function InviteLink({ invite }: { invite: NonNullable<InviteState["invite"]> }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const message = [
    `Hello ${invite.fullName},`,
    `Here is your link to set up ${invite.clinicName}'s AEVORO professional account:`,
    invite.link,
    "The link works once and expires in 7 days. Please don't forward it.",
  ].join("\n\n");
  return (
    <div className="space-y-4">
      <Alert tone="success">
        The link for {invite.fullName} is ready. Send it now: it is shown only this once, works once and expires in 7 days.
      </Alert>
      <Field label="Set-up link" name="inviteLink" readOnly value={invite.link} onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          onClick={() => navigator.clipboard.writeText(invite.link).then(() => setCopied("yes"), () => setCopied("failed"))}
        >
          Copy link
        </Button>
        <ButtonLink variant="secondary" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          WhatsApp
        </ButtonLink>
        <ButtonLink
          variant="secondary"
          href={`mailto:${encodeURIComponent(invite.email).replace(/%40/g, "@")}?subject=${encodeURIComponent("Your AEVORO professional account")}&body=${encodeURIComponent(message)}`}
        >
          Email
        </ButtonLink>
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {copied === "yes"
          ? "Link copied."
          : copied === "failed"
            ? "Your browser didn't allow copying. Select the link above and copy it."
            : `They choose their own password and sign in with ${invite.email}.`}
      </p>
    </div>
  );
}

function PersonFields({ state }: { state: InviteState }) {
  const value = (name: string) => (state.values?.[name] as string) ?? "";
  return (
    <>
      <Field label="Professional's full name" name="fullName" required autoComplete="off" defaultValue={value("fullName")} errors={state.errors?.fullName} />
      <Field
        label="Professional's email"
        name="email"
        type="email"
        required
        autoComplete="off"
        hint="They will sign in with this email."
        defaultValue={value("email")}
        errors={state.errors?.email}
      />
    </>
  );
}

function ClinicForm({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(addClinic, {});
  if (state.invite) {
    return (
      <div className="space-y-6">
        <InviteLink invite={state.invite} />
        <Button type="button" variant="secondary" onClick={onDone}>
          Add another clinic
        </Button>
      </div>
    );
  }
  const value = (name: string) => (state.values?.[name] as string) ?? "";
  return (
    <form action={action} noValidate className="space-y-5">
      {state.message && <Alert tone="error">{state.message}</Alert>}
      <Field label="Clinic name" name="clinicName" required autoComplete="off" defaultValue={value("clinicName")} errors={state.errors?.clinicName} />
      <SelectField key={value("country")} label="Country" name="country" options={COUNTRIES} required defaultValue={value("country") || "MY"} errors={state.errors?.country} />
      <Field
        label="Purchase reference"
        name="purchaseReference"
        optional
        autoComplete="off"
        hint="For example, the invoice or order number. Only you see it."
        defaultValue={value("purchaseReference")}
        errors={state.errors?.purchaseReference}
      />
      <PersonFields state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Adding…" : "Add clinic"}
      </Button>
    </form>
  );
}

export function AddClinic() {
  const [round, setRound] = useState(0);
  return <ClinicForm key={round} onDone={() => setRound(round + 1)} />;
}

function PersonForm({ clinicId, clinicName, onDone }: { clinicId: string; clinicName: string; onDone: () => void }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteProfessional.bind(null, clinicId, clinicName), {});
  if (state.invite) {
    return (
      <div className="space-y-6">
        <InviteLink invite={state.invite} />
        <Button type="button" variant="secondary" onClick={onDone}>
          Invite someone else
        </Button>
      </div>
    );
  }
  return (
    <form action={action} noValidate className="space-y-5">
      {state.message && <Alert tone="error">{state.message}</Alert>}
      <PersonFields state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Making the link…" : "Make set-up link"}
      </Button>
    </form>
  );
}

export function InviteProfessional(props: { clinicId: string; clinicName: string }) {
  const [round, setRound] = useState(0);
  return <PersonForm key={round} {...props} onDone={() => setRound(round + 1)} />;
}
