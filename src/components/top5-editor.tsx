"use client";

import { useActionState } from "react";
import { saveTop5, type PlanState } from "@/app/clinic/assessments/[id]/actions";
import { Alert, Button } from "@/components/ui";

/** The professional's editor for the client's Top 5 actions. Empty boxes are left out. */
export function Top5Editor({ assessmentId, items }: { assessmentId: string; items: string[] }) {
  const [state, action, pending] = useActionState<PlanState, FormData>(saveTop5, {});
  const boxes = [...items, ...Array(5).fill("")].slice(0, 5);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="assessment_id" value={assessmentId} />
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      <ol className="space-y-2">
        {boxes.map((text, i) => (
          <li key={`${i}-${text}`} className="flex items-center gap-3">
            <span className="data w-5 text-muted">{i + 1}</span>
            <input
              name="action"
              defaultValue={text}
              maxLength={200}
              aria-label={`Action ${i + 1}`}
              className="min-h-11 w-full rounded-[var(--radius-md)] border border-control bg-white px-3 text-sm"
            />
          </li>
        ))}
      </ol>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Save Top 5 for the client"}
      </Button>
    </form>
  );
}
