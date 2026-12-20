import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reports" };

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

async function ReportList() {
  const { customer } = await requireCustomer();
  const supabase = await createClient();
  const { data } = await supabase
    .from("skin_assessments")
    .select("id, assessment_number, report_number, assessed_at, age_at_assessment, full_name_at_assessment, is_demo, report_documents(sha256, generated_at)")
    .eq("customer_id", customer.id)
    .eq("status", "completed")
    .order("assessed_at", { ascending: false });
  const rows = (data ?? []) as Row[];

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
    <Card className="p-0 sm:p-0">
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-8">
            <div className="min-w-0 space-y-1">
              <Link href={`/portal/assessments/${r.id}`} className="font-medium text-action underline-offset-4 hover:underline">
                Skin analysis {r.assessment_number}
              </Link>
              <p className="text-sm text-muted">
                {formatDateTime(r.assessed_at)} · {r.full_name_at_assessment}, age {r.age_at_assessment}
              </p>
              <p className="data text-xs text-muted">
                {r.report_number}
                {r.report_documents[0] && <> · fingerprint {r.report_documents[0].sha256.slice(0, 12)}</>}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {r.is_demo && <span className="rounded-full bg-[#fff6e5] px-3 py-1 text-sm text-demo">DEMO DATA</span>}
              <a
                href={`/portal/assessments/${r.id}/report`}
                download
                className="inline-flex min-h-11 items-center rounded-full border border-control px-5 text-[13px] font-medium uppercase tracking-[0.12em] hover:border-ink"
                aria-label={`Download PDF for skin analysis ${r.assessment_number}`}
              >
                PDF
              </a>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function ReportsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Report history</Eyebrow>
        <PageTitle>Your reports</PageTitle>
        <p className="max-w-2xl text-muted">
          Every skin analysis has its own report. Reports keep the name and age from the day they were made, and are never
          replaced.
        </p>
      </div>
      <Alert tone="info">Each PDF has a fingerprint, so anyone can check it hasn&apos;t been changed since it was made.</Alert>
      <Link href="/portal/compare" className="inline-block text-action underline-offset-4 hover:underline">
        Compare two analyses
      </Link>
      <Suspense fallback={<p className="text-muted">Loading your reports…</p>}>
        <ReportList />
      </Suspense>
    </div>
  );
}
