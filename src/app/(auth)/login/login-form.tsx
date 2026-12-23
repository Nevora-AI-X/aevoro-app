"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import type { FormState } from "@/lib/validation";
import { signIn } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {});
  const params = useSearchParams();
  const confirmed = params.get("confirmed") === "1";
  return (
    <form action={action} className="space-y-5" noValidate>
      {confirmed && <Alert tone="success">Your email is confirmed. Please sign in.</Alert>}
      {state.message && (
        <Alert tone="error">
          {state.message}{" "}
          {state.values?.unconfirmed === true && (
            <Link href="/confirm-email" className="font-medium text-action underline underline-offset-4">
              Send a new link
            </Link>
          )}
        </Alert>
      )}
      <input type="hidden" name="next" value={params.get("next") ?? "/portal"} />
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={(state.values?.email as string) ?? ""}
        errors={state.errors?.email}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        errors={state.errors?.password}
      />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <div className="flex flex-col gap-2 text-sm sm:flex-row sm:justify-between">
        <Link href="/forgot-password" className="text-action underline-offset-4 hover:underline">
          Forgot your password?
        </Link>
        <Link href="/signup" className="text-action underline-offset-4 hover:underline">
          New here? Create an account
        </Link>
      </div>
    </form>
  );
}
