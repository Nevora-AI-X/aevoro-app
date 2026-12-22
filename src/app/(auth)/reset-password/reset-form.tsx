"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, Button, Card, Field } from "@/components/ui";
import { setNewPassword, type ResetState } from "../actions";

export function ExpiredLink() {
  return (
    <div className="space-y-5">
      <Alert tone="error">This reset link is no longer valid. It may have been used already or expired.</Alert>
      <Link href="/forgot-password" className="text-action underline-offset-4 hover:underline">
        Get a new link
      </Link>
    </div>
  );
}

export function ResetForm({ tokenHash }: { tokenHash: string }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(setNewPassword, {});
  // Kept here because a form is cleared after each send, and the code step still needs them.
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  if (state.expired) return <ExpiredLink />;
  return (
    <Card>
      <form action={action} className="space-y-5" noValidate>
        <input type="hidden" name="token_hash" value={tokenHash} />
        <Field
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          hint="At least 10 characters, with an uppercase letter, a lowercase letter and a number."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          errors={state.errors?.password}
        />
        <Field
          label="Type the password again"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          errors={state.errors?.confirm}
        />
        {state.needsCode && (
          <>
            <Alert>Your account has two-step sign-in. Enter the code from your authenticator app to save the new password.</Alert>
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
          </>
        )}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </Card>
  );
}
