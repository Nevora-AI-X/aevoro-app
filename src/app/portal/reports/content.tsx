"use client";

import Link from "next/link";
import { SearchForm } from "@/components/search-form";
import { Card } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { cleanQuery, reportMatches } from "@/lib/report-search";
import { createClient } from "@/lib/supabase/client";
import { DownloadButton } from "@/components/download-button";
import { fetchPdf } from "@/lib/server-functions";
import { live } from "@/components/live";

type Row = {
  id: string;
  assessment_number: number;
  report_number: string;
  assessed_at: string;
  age_at_assessment: number;
  full_name_at_assessment: string;
  is_demo: boolean;
  report_documents: { sha256: string; generated_at: string }[];
};

export const ReportList = live(async (query) => {
  const { customer } = await requireCustomer();
  const q = cleanQuery(query.q);
  const supabase = createClient();
  const { data } = await supabase
    .from("skin_assessments")
    .select("id, assessment_number, report_number, assessed_at, age_at_assessment, full_name_at_assessment, is_demo, report_documents(sha256, generated_at)")
    .eq("customer_id", customer.id)
    .eq("status", "completed")
    .order("assessed_at", { ascending: false });
  const rows = (data ?? []) as Row[];
  const shown = q ? rows.filter((r) => reportMatches(r, q)) : rows;

  if (!rows.length) {
    return (
      <Card className="space-y-3">
        <p className="text-muted">You don&apos;t have any reports yet.</p>
        <Link href="/portal/scan" className="text-action underline-offset-4 hover:underline">
          Start your first skin analysis
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <SearchForm
        q={q}
        label="Search your reports"
        placeholder="Name, report number or date"
        action="/portal/reports"
        clearHref="/portal/reports"
      />
      {shown.length === 0 ? (
        <Card>
          <p className="text-muted">
            No report matches “{q}”. Try a name, a report number such as AEVORO-R-2026-000001, or a date such as
            20/12/2026.
          </p>
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-line">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-8">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    <Link href={`/portal/assessments?id=${r.id}`} className="text-action underline-offset-4 hover:underline">
                      {r.full_name_at_assessment}
                    </Link>
                    <span className="font-normal text-muted"> · Skin analysis {r.assessment_number}</span>
                  </p>
                  <p className="text-sm text-muted">
                    {formatDateTime(r.assessed_at)} · age {r.age_at_assessment}
                  </p>
                  <p className="data text-xs text-muted">
                    {r.report_number}
                    {r.report_documents[0] && <> · fingerprint {r.report_documents[0].sha256.slice(0, 12)}</>}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {r.is_demo && <span className="rounded-full bg-[#fff6e5] px-3 py-1 text-sm text-demo">DEMO DATA</span>}
                  <DownloadButton
                    file={() => fetchPdf(r.id, "report")}
                    className="inline-flex min-h-11 items-center rounded-full border border-control px-5 text-[13px] font-medium uppercase tracking-[0.12em] hover:border-ink"
                    label={`Download PDF for ${r.full_name_at_assessment}, skin analysis ${r.assessment_number}`}
                  >
                    PDF
                  </DownloadButton>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}, "Loading your reports…");
