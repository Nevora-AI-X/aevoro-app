import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoticeReminder } from "@/components/notice-reminder";
import { SearchForm } from "@/components/search-form";
import { ProgressCard } from "@/components/progress-card";
import { Alert, Button, ButtonLink, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { firstName, formatDate } from "@/lib/format";
import { noticeAccepted } from "@/lib/notice-status";
import { cleanQuery, reportMatches } from "@/lib/report-search";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

type AssessmentRow = {
  id: string;
  assessment_number: number;
  report_number: string;
  assessed_at: string;
  age_at_assessment: number;
  full_name_at_assessment: string;
  status: "pending" | "completed" | "failed";
  overall_score: number | null;
  is_demo: boolean;
};

function Stat({ label, value, mono, className = "" }: { label: string; value: string; mono?: boolean; className?: string }) {
  return (
    <div className={`rounded-[var(--radius-md)] border border-line bg-white/80 p-5 ${className}`}>
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-2 text-xl ${mono ? "data !text-lg" : "font-display font-normal"}`}>{value}</p>
    </div>
  );
}

async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ customer, profile }, params] = await Promise.all([requireCustomer(), searchParams]);
  const supabase = await createClient();
  const [{ data: assessments }, { data: imageConsent }, accepted] = await Promise.all([
    supabase
      .from("skin_assessments")
      .select("id, assessment_number, report_number, assessed_at, age_at_assessment, full_name_at_assessment, status, overall_score, is_demo")
      .eq("customer_id", customer.id)
      .order("assessed_at", { ascending: false }),
    supabase
      .from("current_consents")
      .select("granted")
      .eq("customer_id", customer.id)
      .eq("consent_type", "image_processing")
      .maybeSingle(),
    noticeAccepted(customer.id),
  ]);
  const rows = (assessments ?? []) as AssessmentRow[];
  const completed = rows.filter((r) => r.status === "completed");
  const latest = completed[0];
  const canScan = accepted && imageConsent?.granted === true;
  const q = cleanQuery(params.q);
  const shown = q ? rows.filter((r) => reportMatches(r, q)) : rows;

  return (
    <div className="space-y-8">
      {params.welcome === "1" && (
        <Alert tone="success">
          Your skin record is ready. Your AEVORO Customer ID is <span className="data">{customer.customer_code}</span>.
        </Alert>
      )}
      {params.password === "updated" && <Alert tone="success">Your password has been updated.</Alert>}
      {!accepted && customer.status === "active" && <NoticeReminder />}

      <div className="space-y-3">
        <Eyebrow>Your skin record</Eyebrow>
        <PageTitle>Welcome, {firstName(profile.full_name)}</PageTitle>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Customer ID" value={customer.customer_code} mono className="col-span-2 lg:col-span-1" />
        <Stat label="Age" value={`${profile.age_years}`} />
        <Stat label="Latest skin analysis" value={latest ? formatDate(latest.assessed_at) : "None yet"} />
        <Stat label="Skin reports" value={`${completed.length}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Latest assessment</h2>
          {latest ? (
            <div className="space-y-2">
              <p>
                Report <span className="data">{latest.report_number}</span> from {formatDate(latest.assessed_at)}, at age{" "}
                {latest.age_at_assessment}.
              </p>
              {latest.is_demo && <Alert tone="demo">DEMO DATA. This report was made by the test engine, not a real skin analysis.</Alert>}
              <Link href={`/portal/assessments/${latest.id}`} className="inline-block text-action underline-offset-4 hover:underline">
                View results
              </Link>
            </div>
          ) : (
            <p className="text-muted">Your first skin analysis will appear here, with a summary of what it found.</p>
          )}
        </Card>
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">New skin analysis</h2>
          <p className="text-muted">
            A guided photo with your phone or computer camera. Each analysis is saved as a new report and never
            replaces an older one.
          </p>
          {canScan && customer.status === "active" ? (
            <ButtonLink href="/portal/scan">Start a new skin analysis</ButtonLink>
          ) : (
            <>
              <Button type="button" disabled aria-describedby="scan-off">
                Start a new skin analysis
              </Button>
              <p id="scan-off" className="text-sm text-muted">
                {customer.status !== "active"
                  ? "Your account is being deleted, so new analyses can't be started."
                  : !accepted
                    ? "Please accept the new privacy notice first."
                  : "Photo processing consent is switched off. Turn it on in your profile to analyse your skin."}
              </p>
            </>
          )}
        </Card>
      </div>

      <ProgressCard customerId={customer.id} hrefFor={(id) => `/portal/assessments/${id}`} staff={false} />

      <Card className="space-y-4" id="history">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-light">Report history</h2>
          <p className="text-sm text-muted">Every report keeps your name and age from the day it was made.</p>
        </div>
        {rows.length > 0 && (
          <SearchForm
            q={q}
            label="Search your reports"
            placeholder="Name, report number or date"
            action="/portal#history"
            clearHref="/portal#history"
          />
        )}
        {rows.length === 0 ? (
          <p className="text-muted">No reports yet.</p>
        ) : shown.length === 0 ? (
          <p className="text-muted">
            No report matches “{q}”. Try a name, a report number such as AEVORO-R-2026-000001, or a date such as
            20/12/2026.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-4">
                <div className="min-w-0">
                  <p className="font-medium">
                    {r.status === "completed" ? (
                      <Link href={`/portal/assessments/${r.id}`} className="text-action underline-offset-4 hover:underline">
                        {r.full_name_at_assessment}
                      </Link>
                    ) : (
                      r.full_name_at_assessment
                    )}
                    <span className="font-normal text-muted"> · Skin analysis {r.assessment_number}</span>
                  </p>
                  <p className="text-sm text-muted">
                    {formatDate(r.assessed_at)} · age {r.age_at_assessment}
                  </p>
                  <p className="data text-xs text-muted">{r.report_number}</p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  {r.is_demo && <span className="rounded-full bg-[#fff6e5] px-3 py-1 text-demo">DEMO DATA</span>}
                  <span className="rounded-full border border-line px-3 py-1 text-muted">
                    {r.status === "completed" ? "Completed" : r.status === "failed" ? "Did not complete" : "In progress"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-2xl font-light">Skin progress</h2>
        <p className="text-muted">
          Progress charts appear after your second analysis. We only compare scans taken in similar conditions with
          the same analysis engine, so changes in lighting are never shown as changes in your skin.
        </p>
        <Link href="/portal/profile" className="inline-block text-sm text-action underline-offset-4 hover:underline">
          Review your profile and consents
        </Link>
      </Card>
    </div>
  );
}

export default function DashboardPage(props: PageProps<"/portal">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading your skin record…</p>}>
      <Dashboard searchParams={props.searchParams} />
    </Suspense>
  );
}
