"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import type { FormState } from "@/lib/validation";

/** A button that says what will happen and asks once more before doing it. */
export function ConfirmButton({
  label,
  question,
  confirmLabel,
  action,
  variant = "secondary",
}: {
  label: string;
  question: string;
  confirmLabel: string;
  action: () => Promise<FormState>;
  variant?: "secondary" | "danger";
}) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  if (!asking) {
    return (
      <Button type="button" variant={variant} onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={label} className="max-w-md space-y-3">
      <p className="text-sm">{question}</p>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant={variant}
          autoFocus
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await action();
              if (result.ok) setAsking(false);
              else setError(result.message);
            })
          }
        >
          {pending ? "Saving…" : confirmLabel}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => setAsking(false)}>
          Keep as is
        </Button>
      </div>
    </div>
  );
}
