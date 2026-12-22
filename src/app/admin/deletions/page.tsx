import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { finishDeletion, recordReminder, startInactiveDeletion } from "../actions";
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

type Inactive = {
  customer_id: string;
  customer_code: string;
  full_name: string | null;
  email: string | null;
  last_active: string;
  reminded_at: string | null;
  delete_from: string | null;
};

function reminderEmail(a: Inactive) {
  const body = `Hello ${a.full_name ?? ""},

You haven't used your AEVORO account since ${formatDate(a.last_active)}. To keep it, please sign in within 30 days. If you don't, we will delete your account, photos and reports, and they can't be brought back.

Anda tidak menggunakan akaun AEVORO anda sejak ${formatDate(a.last_active)}. Untuk mengekalkannya, sila log masuk dalam tempoh 30 hari. Jika tidak, kami akan memadamkan akaun, foto dan laporan anda, dan semuanya tidak boleh dikembalikan.

AEVORO`;
  return `mailto:${encodeURIComponent(a.email ?? "")}?subject=${encodeURIComponent("Your AEVORO account / Akaun AEVORO anda")}&body=${encodeURIComponent(body)}`;
}

async function InactiveAccounts() {
  await requireAdmin();
  const { data, error } = await (await createClient()).rpc("admin_inactive_accounts");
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
                {a.reminded_at && ` · reminder sent ${formatDate(a.reminded_at)} · can be deleted from ${formatDate(a.delete_from)}`}
              </p>
            </div>
            {!a.reminded_at ? (
              <div className="flex flex-wrap items-center gap-4">
                <a href={reminderEmail(a)} className="text-sm text-action underline-offset-4 hover:underline">
                  Write the reminder email
                </a>
                <ConfirmButton
                  label="I sent the reminder"
                  question="This starts the 30 days. Only confirm if the email has really been sent."
                  confirmLabel="Yes, it was sent"
                  action={recordReminder.bind(null, a.customer_id)}
                />
              </div>
            ) : (
              a.delete_from &&
              Date.parse(a.delete_from) <= now && (
                <ConfirmButton
                  label="Move to deletion"
                  question="This adds the account to the deletion requests above, where you confirm the deletion."
                  confirmLabel="Yes, move it"
                  action={startInactiveDeletion.bind(null, a.customer_id)}
                />
              )
            )}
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
      <div className="space-y-3 pt-4">
        <h2 className="font-display text-2xl font-light">Unused accounts</h2>
        <p className="max-w-2xl text-muted">
          Accounts nobody has used for 24 months. Send the reminder from your own email, then record it here. After 30
          days without a sign-in the account can be deleted.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading accounts…</p>}>
        <InactiveAccounts />
      </Suspense>
    </div>
  );
}
