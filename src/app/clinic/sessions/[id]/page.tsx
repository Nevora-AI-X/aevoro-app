import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ComparisonView } from "@/components/comparison";
import { Alert, ButtonLink, Card, Eyebrow, PageTitle } from "@/components/ui";
import { loadPhotoSummary } from "@/lib/assessments/summary";
import { requireStaff } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { areasText, beforeAfterPair, sessionLabel, TIMING_LABEL, toVisit, VISIT_SELECT, type Timing } from "@/lib/treatments";
import { markInError } from "./actions";
import { ErrorForm } from "./error-form";

export const metadata: Metadata = { title: "Treatment visit" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function VisitContent({ params, searchParams }: PageProps<"/clinic/sessions/[id]">) {
  const [, { id }, query] = await Promise.all([requireStaff(), params, searchParams]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  const { data: row } = await supabase.from("treatment_sessions").select(`customer_id, ${VISIT_SELECT}`).eq("id", id).maybeSingle();
  if (!row) notFound();
  const customerId = (row as { customer_id: string }).customer_id;
  const { error: denied } = await supabase.rpc("log_customer_view", { p_customer: customerId, p_page: "visit" });
  if (denied) notFound();

  const visit = toVisit(row as never);
  const [{ data: profile }, { data: customer }] = await Promise.all([
    supabase.from("current_profiles").select("full_name").eq("customer_id", customerId).maybeSingle(),
    supabase.from("customers").select("customer_code, status").eq("id", customerId).maybeSingle(),
  ]);
  const pair = beforeAfterPair(visit);
  const [before, after] = pair
    ? await Promise.all([loadPhotoSummary(supabase, pair.before), loadPhotoSummary(supabase, pair.after)])
    : [null, null];
  const open = visit.status === "active" && customer?.status === "active";
  const saved = query.photo === "before" || query.photo === "after" ? (query.photo as Timing) : null;

  return (
    <div className="space-y-8">
      {saved && (
        <Alert tone="success">
          {TIMING_LABEL[saved]} photo saved. It has its own report, and the client can see it in their AEVORA account.
        </Alert>
      )}
      <div className="space-y-3">
        <Eyebrow>Treatment visit</Eyebrow>
        <PageTitle>{sessionLabel(visit.treatment, visit.sessionNumber)}</PageTitle>
        <p className="text-muted">
          <Link href={`/clinic/customers/${customerId}`} className="text-action underline-offset-4 hover:underline">
            {profile?.full_name ?? "Client"}
          </Link>{" "}
          · <span className="data">{customer?.customer_code}</span> · {formatDateTime(visit.performedAt)} · {visit.clinic}
        </p>
      </div>

      {visit.status === "entered_in_error" && (
        <Alert tone="error">
          This visit was marked as entered in error: {visit.errorReason}. It stays in the record but is not counted.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-display text-2xl font-light">Visit details</h2>
          <dl className="space-y-3">
            <div>
              <dt className="text-sm text-muted">Areas treated</dt>
              <dd>{areasText(visit.areas)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Notes</dt>
              <dd className="whitespace-pre-line">{visit.notes ?? "None"}</dd>
            </div>
          </dl>
        </Card>
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Photos</h2>
          {visit.photos.length === 0 ? (
            <p className="text-muted">No photos yet. Take one before the treatment and one after.</p>
          ) : (
            <ul className="space-y-2">
              {visit.photos.map((p) => (
                <li key={p.assessmentId} className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/clinic/assessments/${p.assessmentId}`} className="text-action underline-offset-4 hover:underline">
                    Skin analysis {p.assessmentNumber}
                  </Link>
                  <span className="text-sm text-muted">
                    {TIMING_LABEL[p.timing]} · {formatDateTime(p.assessedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {open && (
            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:flex-wrap">
              <ButtonLink href={`/clinic/sessions/${id}/photo?timing=before`} variant={visit.photos.some((p) => p.timing === "before") ? "secondary" : "primary"}>
                Take before photo
              </ButtonLink>
              <ButtonLink href={`/clinic/sessions/${id}/photo?timing=after`} variant={visit.photos.some((p) => p.timing === "before") ? "primary" : "secondary"}>
                Take after photo
              </ButtonLink>
            </div>
          )}
        </Card>
      </div>

      {before && after && (
        <Card className="space-y-6">
          <h2 className="font-display text-2xl font-light">Before and after this visit</h2>
          <ComparisonView a={before} b={after} hrefFor={(x) => `/clinic/assessments/${x}`} />
          <Link href={`/clinic/customers/${customerId}/compare?a=${pair!.before}`} className="inline-block text-action underline-offset-4 hover:underline">
            Compare with another visit
          </Link>
        </Card>
      )}

      {visit.status === "active" && (
        <Card className="max-w-2xl space-y-4 border-error/30">
          <h2 className="font-display text-2xl font-light">Recorded by mistake?</h2>
          <p className="text-muted">
            Treatment records can&apos;t be edited or deleted. If this visit is wrong, mark it as entered in error and
            record it again. Its photos stay in the client&apos;s history.
          </p>
          <ErrorForm action={markInError.bind(null, id)} />
        </Card>
      )}
    </div>
  );
}

export default function VisitPage(props: PageProps<"/clinic/sessions/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading the visit…</p>}>
      <VisitContent {...props} />
    </Suspense>
  );
}
