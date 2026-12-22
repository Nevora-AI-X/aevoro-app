"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import { issueQuote, type IssueState } from "../actions";

export function IssueForm({ quoteId, discount, validUntil, notes }: { quoteId: string; discount: number; validUntil: string; notes: string }) {
  const [state, action, pending] = useActionState<IssueState, FormData>(issueQuote, {});
  const field = "min-h-11 w-full rounded-[var(--radius-md)] border border-control bg-white px-3 text-sm";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="quotation_id" value={quoteId} />
      {state.message && <Alert tone="error">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Discount (MYR)</span>
          <input name="discount" type="number" min="0" step="0.01" defaultValue={discount} className={field} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Valid until</span>
          <input name="valid_until" type="date" defaultValue={validUntil} required className={field} />
        </label>
      </div>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Notes for the client (optional)</span>
        <textarea name="notes" defaultValue={notes} maxLength={2000} rows={3} className={`${field} py-2`} />
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Issuing…" : "Issue quotation"}
      </Button>
      <p className="text-xs text-muted">Once issued, the quotation can&apos;t be changed. To change it, make a new version.</p>
    </form>
  );
}
