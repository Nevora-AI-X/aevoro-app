import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clients" };

async function ClientList({ searchParams }: { searchParams: PageProps<"/clinic">["searchParams"] }) {
  const [{ staff, clinicName }, query] = await Promise.all([requireStaff(), searchParams]);
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  const supabase = await createClient();

  // Row-level security returns only clients who linked this clinic and agreed to clinic sharing.
  const [{ data: profiles }, { data: customers }, { data: code }] = await Promise.all([
    supabase.from("current_profiles").select("customer_id, full_name, age_years"),
    supabase.from("customers").select("id, customer_code, status"),
    supabase.rpc("staff_clinic_code"),
  ]);
  const byId = new Map((customers ?? []).map((c) => [c.id, c]));
  const needle = q.toLowerCase();
  const rows = (profiles ?? [])
    .map((p) => ({ ...p, customer: byId.get(p.customer_id) }))
    .filter((r) => r.customer)
    .filter((r) => !needle || r.full_name.toLowerCase().includes(needle) || r.customer!.customer_code.toLowerCase().includes(needle))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-muted">
          {staff.full_name}
          {clinicName ? ` · ${clinicName}` : ""}
        </p>
        {code && (
          <p className="text-sm text-muted">
            Clinic code for clients: <span className="data text-ink">{code}</span>
          </p>
        )}
      </div>
      <form role="search" className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="q" className="sr-only">
          Search by name or Customer ID
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q}
          placeholder="Search by name or Customer ID"
          className="block min-h-12 w-full rounded-[var(--radius-sm)] border border-control bg-white px-4 text-base sm:max-w-md"
        />
        <button
          type="submit"
          className="inline-flex min-h-12 items-center justify-center rounded-full border border-control px-6 text-[13px] font-medium uppercase tracking-[0.12em] hover:border-ink"
        >
          Search
        </button>
      </form>
      {rows.length === 0 ? (
        <Card className="space-y-2">
          <p>{q ? "No client matches that search." : "No clients have shared their record with your clinic yet."}</p>
          <p className="text-sm text-muted">
            Clients link their record in their AEVORO profile with your clinic code. You only see clients who have done
            that and agreed to share.
          </p>
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.customer_id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
                <div className="min-w-0">
                  <Link href={`/clinic/customers/${r.customer_id}`} className="font-medium text-action underline-offset-4 hover:underline">
                    {r.full_name}
                  </Link>
                  <p className="text-sm text-muted">
                    <span className="data">{r.customer!.customer_code}</span> · age {r.age_years}
                    {r.customer!.status !== "active" ? " · account being deleted" : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function ClinicHome(props: PageProps<"/clinic">) {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Clinic</Eyebrow>
        <PageTitle>Clients</PageTitle>
      </div>
      <Suspense fallback={<p className="text-muted">Loading clients…</p>}>
        <ClientList searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
