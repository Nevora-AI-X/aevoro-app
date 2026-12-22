import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { areasText, beforeAfterPair, sessionLabel, TIMING_LABEL, toVisit, VISIT_SELECT } from "@/lib/treatments";

export const metadata: Metadata = { title: "Treatments" };

async function TreatmentList() {
  const { customer } = await requireCustomer();
  const supabase = await createClient();
  const [{ data: rows }, { data: link }, { count }] = await Promise.all([
    supabase.from("treatment_sessions").select(VISIT_SELECT).eq("customer_id", customer.id).order("performed_at", { ascending: false }),
    supabase.from("customers").select("clinic_id").eq("id", customer.id).maybeSingle(),
    supabase.from("skin_assessments").select("id", { count: "exact", head: true }).eq("customer_id", customer.id).eq("status", "completed"),
  ]);
  const visits = (rows ?? []).map((r) => toVisit(r as never));

  return (
    <div className="space-y-6">
      {(count ?? 0) >= 2 && (
        <Link href="/portal/compare" className="inline-block text-action underline-offset-4 hover:underline">
          Compare any two of your analyses
        </Link>
      )}
      {visits.length === 0 ? (
        <Card className="space-y-3">
          <p>No treatments recorded yet.</p>
          <p className="text-sm text-muted">
            When your clinic records a treatment, it appears here with the photos taken before and after it.
            {link?.clinic_id ? "" : " To let a clinic record your treatments, link the clinic in your profile with the code they give you."}
          </p>
          {!link?.clinic_id && (
            <Link href="/portal/privacy#clinic" className="inline-block text-action underline-offset-4 hover:underline">
              Link your clinic
            </Link>
          )}
        </Card>
      ) : (
        <ol className="space-y-4">
          {visits.map((v) => {
            const pair = beforeAfterPair(v);
            const wrong = v.status === "entered_in_error";
            return (
              <li key={v.id}>
                <Card className={`space-y-4 ${wrong ? "opacity-70" : ""}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h2 className={`font-display text-2xl font-light ${wrong ? "line-through" : ""}`}>
                      {sessionLabel(v.treatment, v.sessionNumber)}
                    </h2>
                    <p className="text-sm text-muted">
                      {formatDateTime(v.performedAt)} · {v.clinic}
                    </p>
                  </div>
                  {wrong && (
                    <p className="text-sm text-error">The clinic marked this visit as entered in error: {v.errorReason}</p>
                  )}
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-muted">Areas treated</dt>
                      <dd>{areasText(v.areas)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Clinic notes</dt>
                      <dd className="whitespace-pre-line">{v.notes ?? "None"}</dd>
                    </div>
                  </dl>
                  {v.photos.length > 0 && (
                    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                      {v.photos.map((p) => (
                        <li key={p.assessmentId}>
                          <Link href={`/portal/assessments/${p.assessmentId}`} className="text-action underline-offset-4 hover:underline">
                            {TIMING_LABEL[p.timing]}: skin analysis {p.assessmentNumber}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  {pair && (
                    <Link
                      href={`/portal/compare?a=${pair.before}&b=${pair.after}`}
                      className="inline-flex min-h-11 items-center rounded-full border border-control px-5 text-[13px] font-medium uppercase tracking-[0.12em] hover:border-ink"
                    >
                      Compare before and after
                    </Link>
                  )}
                </Card>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export default function TreatmentsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Treatments</Eyebrow>
        <PageTitle>Your treatment record</PageTitle>
        <p className="max-w-2xl text-muted">
          Every treatment your clinic records, numbered for each treatment, with the photos taken before and after it.
          Records are never changed or deleted. A mistake is marked as entered in error.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading your treatments…</p>}>
        <TreatmentList />
      </Suspense>
    </div>
  );
}
