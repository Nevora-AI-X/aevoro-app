import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SearchForm } from "@/components/search-form";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { cleanQuery, clientMatches, reportMatches } from "@/lib/report-search";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clients" };

async function ClientList({ searchParams }: { searchParams: PageProps<"/clinic">["searchParams"] }) {
  const [{ staff, clinicName }, query] = await Promise.all([requireStaff(), searchParams]);
  const q = cleanQuery(query.q);
  const supabase = await createClient();

  // Row-level security returns only clients who linked this clinic and agreed to clinic sharing.
  const [{ data: profiles }, { data: customers }, { data: code }, { data: assessments }] = await Promise.all([
    supabase.from("current_profiles").select("customer_id, full_name, age_years"),
    supabase.from("customers").select("id, customer_code, status"),
    supabase.rpc("staff_clinic_code"),
    supabase
      .from("skin_assessments")
      .select("id, customer_id, report_number, assessed_at, full_name_at_assessment")
      .eq("status", "completed")
      .order("assessed_at", { ascending: false })
      .limit(2000),
  ]);
  const byId = new Map((customers ?? []).map((c) => [c.id, c]));
  const reports = (assessments ?? []).map((a) => ({ ...a, customer_code: byId.get(a.customer_id)?.customer_code ?? "" }));
  const latest = new Map<string, (typeof reports)[number]>();
  for (const r of reports) if (!latest.has(r.customer_id)) latest.set(r.customer_id, r);
  const matchingReports = q ? reports.filter((r) => reportMatches(r, q)) : [];
  const withMatchingReport = new Set(matchingReports.map((r) => r.customer_id));
  const rows = (profiles ?? [])
    .map((p) => ({ ...p, customer: byId.get(p.customer_id) }))
    .filter((r) => r.customer)
    .filter((r) => !q || clientMatches({ full_name: r.full_name, customer_code: r.customer!.customer_code }, q) || withMatchingReport.has(r.customer_id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-muted">
          {staff.full_name}
          {clinicName ? ` · ${clinicName}` : ""}
        </p>
        {staff.role === "super_admin" && (
          <Link href="/admin" className="text-sm text-action underline-offset-4 hover:underline">
            Manage clinics
          </Link>
        )}
        {code && (
          <p className="text-sm text-muted">
            Clinic code for clients: <span className="data text-ink">{code}</span>
          </p>
        )}
      </div>
      <SearchForm
        q={q}
        label="Search by name, Customer ID, report number or date"
        placeholder="Name, Customer ID, report number or date"
        action="/clinic"
        clearHref="/clinic"
      />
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
                  {latest.get(r.customer_id) && (
                    <p className="text-sm text-muted">
                      Latest report {formatDate(latest.get(r.customer_id)!.assessed_at)} ·{" "}
                      <span className="data">{latest.get(r.customer_id)!.report_number}</span>
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {matchingReports.length > 0 && (
        <section className="space-y-3" aria-labelledby="matching-reports">
          <h2 id="matching-reports" className="font-display text-2xl font-light">
            Reports matching “{q}”
          </h2>
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-line">
              {matchingReports.slice(0, 50).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
                  <div className="min-w-0">
                    <Link href={`/clinic/assessments/${r.id}`} className="font-medium text-action underline-offset-4 hover:underline">
                      {r.full_name_at_assessment}
                    </Link>
                    <p className="text-sm text-muted">
                      {formatDate(r.assessed_at)} · <span className="data">{r.report_number}</span> ·{" "}
                      <span className="data">{r.customer_code}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          {matchingReports.length > 50 && (
            <p className="text-sm text-muted">Showing the 50 newest of {matchingReports.length} reports. Add a word to narrow the search.</p>
          )}
        </section>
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
