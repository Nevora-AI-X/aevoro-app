"use client";

import { useActionState } from "react";
import { ConsentBox } from "@/components/consents";
import { Alert, Button } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { acceptNotice } from "./actions";

export function AcceptForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptNotice, {});
  const on = (k: string) => state.values?.[k] === "on";
  return (
    <form action={action} noValidate className="space-y-4">
      {state.message && <Alert tone="error">{state.message}</Alert>}
      {/* Remount after each try so ticked boxes stay ticked. */}
      <div key={JSON.stringify(state.values ?? {})} className="space-y-3">
        <ConsentBox name="consentPrivacy" consent="privacy_notice" required defaultChecked={on("consentPrivacy")} errors={state.errors?.consentPrivacy} />
        <ConsentBox name="consentTransfer" consent="overseas_transfer" required defaultChecked={on("consentTransfer")} errors={state.errors?.consentTransfer} />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Accept"}
      </Button>
    </form>
  );
}
