"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Button, Field } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { verifyTotp } from "../../actions";

export function VerifyForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(verifyTotp, {});
  const params = useSearchParams();
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={params.get("next") ?? "/portal"} />
      <Field
        label="Authentication code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        required
        autoFocus
        errors={state.errors?.code}
      />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Checking…" : "Continue"}
      </Button>
    </form>
  );
}
