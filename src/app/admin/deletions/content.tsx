"use client";

import { Alert, Card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { finishDeletion, releaseHold, startInactiveDeletion } from "../actions";
import { ConfirmButton } from "../confirm-button";
import { HoldForm } from "./hold-form";
import { live } from "@/components/live";

type Request = {
  id: string;
  scope: "account" | "image" | "report";
  customer_code: string;
  full_name: string | null;
  email: string | null;
  reason: string | null;
  requested_at: string;
  due_at: string;
  sign_in_left: boolean;
};

const WHAT = { account: "Whole account", image: "One photo", report: "One report" };

function question(r: Request) {
  if (r.sign_in_left) return "The records are already gone. This removes the sign-in that is left.";
  if (r.scope === "account") {
    return `This permanently deletes the profile, photos, reports, treatment history and sign-in of ${r.full_name ?? r.customer_code}. It can't be undone.`;
  }
  return "This permanently deletes the file and its record. It can't be undone.";
}

export const Requests = live(async () => {
  await requireAdmin();
  const { data, error } = await createClient().rpc("admin_deletion_requests");
  if (error) return <Alert tone="error">We couldn&apos;t load the requests. Please refresh the page.</Alert>;
  const requests = (data ?? []) as Request[];
  if (!requests.length) {
    return (
      <Card>
        <p className="text-muted">No open requests.</p>
      </Card>
    );
  }
  return (
    <Card className="p-0 sm:p-0">
      <ul className="divide-y divide-line">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-4 px-6 py-5 sm:px-8">
            <div className="min-w-0 space-y-1">
              <p className="font-medium">
                {WHAT[r.scope]} · {r.full_name ?? "Records already deleted"}
              </p>
              <p className="text-sm text-muted">
                <span className="data">{r.customer_code}</span>
                {r.email && ` · ${r.email}`}
              </p>
              <p className="text-sm text-muted">
                Asked {formatDate(r.requested_at)} · finish by {formatDate(r.due_at)}
              </p>
              {r.reason && <p className="text-sm text-muted">Reason: {r.reason}</p>}
              {r.sign_in_left && <p className="text-sm text-error">Not finished: the sign-in is still there.</p>}
            </div>
            <ConfirmButton
              label={r.sign_in_left ? "Finish deletion" : "Delete permanently"}
              question={question(r)}
              confirmLabel="Yes, delete"
              variant="danger"
              action={finishDeletion.bind(null, r.id)}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}, "Loading requests…");

type Inactive = {
  customer_id: string;
  customer_code: string;
  full_name: string | null;
  email: string | null;
  last_active: string;
  reminded_at: string | null;
  delete_from: string | null;
  failed_attempts: number;
  clinic_records: boolean;
};

export const InactiveAccounts = live(async () => {
  await requireAdmin();
  const { data, error } = await createClient().rpc("admin_inactive_accounts");
  if (error) return <Alert tone="error">We couldn&apos;t load the unused accounts. Please refresh the page.</Alert>;
  const accounts = (data ?? []) as Inactive[];
  if (!accounts.length) {
    return (
      <Card>
        <p className="text-muted">No unused accounts.</p>
      </Card>
    );
  }
  // eslint-disable-next-line react-hooks/purity -- read once per request, after sign-in
  const now = Date.now();
  return (
    <Card className="p-0 sm:p-0">
      <ul className="divide-y divide-line">
        {accounts.map((a) => (
          <li key={a.customer_id} className="flex flex-wrap items-start justify-between gap-4 px-6 py-5 sm:px-8">
            <div className="min-w-0 space-y-1">
              <p className="font-medium">{a.full_name ?? a.customer_code}</p>
              <p className="text-sm text-muted">
                <span className="data">{a.customer_code}</span>
                {a.email && ` · ${a.email}`}
              </p>
              <p className="text-sm text-muted">
                Last used {formatDate(a.last_active)}
                {a.reminded_at && ` · reminder sent ${formatDate(a.reminded_at)} · deleted from ${formatDate(a.delete_from)} unless they sign in`}
              </p>
              {a.failed_attempts > 0 && (
                <p className="text-sm text-error">
                  The reminder couldn&apos;t be sent ({a.failed_attempts} {a.failed_attempts === 1 ? "try" : "tries"}). It is tried again every day.
                </p>
              )}
              {a.clinic_records && <p className="text-sm text-muted">Holds a clinic&apos;s entries, so it is never deleted automatically.</p>}
            </div>
            {a.clinic_records && a.delete_from && Date.parse(a.delete_from) <= now && (
              <ConfirmButton
                label="Move to deletion"
                question="This record holds a clinic's own entries. Only continue once the clinic has confirmed it doesn't need them."
                confirmLabel="Yes, move it"
                action={startInactiveDeletion.bind(null, a.customer_id)}
              />
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}, "Loading accounts…");

type Hold = { id: string; customer_code: string; full_name: string | null; reason: string; placed_at: string };

export const Holds = live(async () => {
  await requireAdmin();
  const { data, error } = await createClient().rpc("admin_holds");
  if (error) return <Alert tone="error">We couldn&apos;t load the holds. Please refresh the page.</Alert>;
  const holds = (data ?? []) as Hold[];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card className="p-0 sm:p-0">
        {holds.length ? (
          <ul className="divide-y divide-line">
            {holds.map((h) => (
              <li key={h.id} className="flex flex-wrap items-start justify-between gap-4 px-6 py-5 sm:px-8">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{h.full_name ?? h.customer_code}</p>
                  <p className="text-sm text-muted">
                    <span className="data">{h.customer_code}</span> · since {formatDate(h.placed_at)}
                  </p>
                  <p className="text-sm text-muted">{h.reason}</p>
                </div>
                <ConfirmButton
                  label="Release"
                  question="The normal deletion rules apply to this account again."
                  confirmLabel="Yes, release it"
                  action={releaseHold.bind(null, h.id)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-6 text-muted sm:p-8">No legal holds.</p>
        )}
      </Card>
      <Card>
        <HoldForm />
      </Card>
    </div>
  );
}, "Loading holds…");
