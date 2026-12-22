import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { finishDeletion } from "../actions";
import { ConfirmButton } from "../confirm-button";

export const metadata: Metadata = { title: "Deletion requests" };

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

async function Requests() {
  await requireAdmin();
  const { data, error } = await (await createClient()).rpc("admin_deletion_requests");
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
}

export default function DeletionsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Admin</Eyebrow>
        <PageTitle>Deletion requests</PageTitle>
        <p className="max-w-2xl text-muted">
          Customers who asked AEVORO to delete their data. The clinic has already lost access. Check the request is really
          theirs, then delete before the date shown.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading requests…</p>}>
        <Requests />
      </Suspense>
    </div>
  );
}
