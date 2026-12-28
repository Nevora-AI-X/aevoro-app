"use client";

import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { AddClinic } from "./invite-forms";
import { AccessStatus, count, type ClinicRow } from "./status";
import { live } from "@/components/live";

export const Clinics = live(async () => {
  await requireAdmin();
  const { data, error } = await createClient().rpc("admin_clinics");
  const clinics = (data ?? []) as ClinicRow[];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Card className="p-0 sm:p-0">
        {error ? (
          <div className="p-6">
            <Alert tone="error">We couldn&apos;t load the clinics. Please refresh the page.</Alert>
          </div>
        ) : clinics.length === 0 ? (
          <p className="p-6 text-muted sm:p-8">No clinics yet. Add the first one when it has bought.</p>
        ) : (
          <ul className="divide-y divide-line">
            {clinics.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
                <div className="min-w-0">
                  <Link href={`/admin/clinics?id=${c.id}`} className="font-medium text-action underline-offset-4 hover:underline">
                    {c.name}
                  </Link>
                  <p className="text-sm text-muted">
                    {count(c.professionals, "professional")} · {count(c.clients, "client")}
                    {c.open_invites > 0 && ` · ${count(c.open_invites, "link")} not used yet`}
                  </p>
                  <p className="text-sm text-muted">
                    Added {formatDate(c.created_at)}
                    {c.purchase_reference && ` · ${c.purchase_reference}`}
                  </p>
                </div>
                <AccessStatus on={c.active} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="space-y-5">
        <h2 className="font-display text-2xl font-light">Add a clinic</h2>
        <AddClinic />
      </Card>
    </div>
  );
}, "Loading clinics…");
