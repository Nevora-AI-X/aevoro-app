import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FacialMap, type MapRegion, type ZoneMetric } from "@/components/facial-map";
import { Alert, ButtonLink, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { ENGINE_NAMES, ENGINE_SUPPORTED } from "@/lib/engines";
import { formatDate, formatDateTime } from "@/lib/format";
import { isShowable, METRIC_INFO, scoreBand, type MetricKey, type Zone } from "@/lib/metrics";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Skin analysis" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function ScoreBar({ score }: { score: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-titanium/50" aria-hidden="true">
      <div className="h-full rounded-full bg-action" style={{ width: `${Math.max(2, Math.min(100, score))}%` }} />
    </div>
  );
}

async function AssessmentContent({ params, searchParams }: PageProps<"/portal/assessments/[id]">) {
  const [{ customer }, { id }, query] = await Promise.all([requireCustomer(), params, searchParams]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  // Row-level security returns nothing unless this assessment is the signed-in customer's.
  const { data: a } = await supabase.from("skin_assessments").select("*").eq("id", id).maybeSingle();
  if (!a || a.customer_id !== customer.id) notFound();

  const [{ data: metrics }, { data: regions }, { data: image }, { data: report }] = await Promise.all([
    supabase.from("skin_metrics").select("metric_key, zone, score, estimate, category").eq("assessment_id", id),
    supabase.from("facial_analysis_regions").select("zone, outline").eq("assessment_id", id),
    supabase.from("assessment_images").select("storage_path, width, height").eq("assessment_id", id).eq("kind", "capture").maybeSingle(),
    supabase.from("report_documents").select("sha256, generated_at").eq("assessment_id", id).order("version", { ascending: false }).limit(1).maybeSingle(),
  ]);

  let photoUrl: string | null = null;
  if (image) {
    const { data } = await createAdminClient().storage.from("assessment-images").createSignedUrl(image.storage_path, 300);
    photoUrl = data?.signedUrl ?? null;
  }

  const supported = ENGINE_SUPPORTED[a.provider] ?? [];
  // Only measurements this engine really produces, and never hidden ones such as skin age when it is off.
  const shown = (metrics ?? [])
    .filter((m) => isShowable(m.metric_key, supported) && m.score !== null)
    .map((m) => ({ key: m.metric_key as MetricKey, zone: m.zone as Zone | "whole", score: Number(m.score) }));
  const whole = shown.filter((m) => m.zone === "whole");
  const zoneMetrics: ZoneMetric[] = shown
    .filter((m): m is { key: MetricKey; zone: Zone; score: number } => m.zone !== "whole")
    .map((m) => ({ zone: m.zone, key: m.key, score: m.score }));
  const quality = a.capture_quality as { source?: string; measures?: { brightness?: number } };

  return (
    <div className="space-y-8">
      {query.new === "1" && <Alert tone="success">Your analysis is saved as assessment {a.assessment_number}. It will never be changed or replaced.</Alert>}
      {a.is_demo && (
        <Alert tone="demo">
          <strong className="font-semibold">DEMO DATA.</strong> These numbers come from the test engine. They are not an
          analysis of your skin and must not be used for any decision.
        </Alert>
      )}

      <div className="space-y-3">
        <Eyebrow>Report {a.report_number}</Eyebrow>
        <PageTitle>Skin analysis {a.assessment_number}</PageTitle>
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-muted">Date</dt>
            <dd>{formatDateTime(a.assessed_at)}</dd>
          </div>
          <div>
            <dt className="text-muted">Name</dt>
            <dd>{a.full_name_at_assessment}</dd>
          </div>
          <div>
            <dt className="text-muted">Age at analysis</dt>
            <dd>{a.age_at_assessment}</dd>
          </div>
          <div>
            <dt className="text-muted">Customer ID</dt>
            <dd className="data">{customer.customer_code}</dd>
          </div>
        </dl>
      </div>

      {a.overall_score !== null && (
        <Card className="flex flex-wrap items-baseline gap-4">
          <h2 className="font-display text-2xl font-light">Overall</h2>
          <p className="data text-3xl">{Math.round(Number(a.overall_score))}</p>
          <p className="text-muted">from {ENGINE_NAMES[a.provider]}</p>
        </Card>
      )}

      <Card className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-light">What the photo shows</h2>
          <p className="text-sm text-muted">Scores run from 0 to 100. Higher means fewer visible signs in this photo.</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {whole.map((m) => (
            <li key={m.key} className="space-y-2 rounded-[var(--radius-md)] border border-line bg-white p-5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium">{METRIC_INFO[m.key].label}</p>
                <p className="data text-lg">{Math.round(m.score)}</p>
              </div>
              <ScoreBar score={m.score} />
              <p className="text-sm text-muted">
                {scoreBand(m.score)}. {METRIC_INFO[m.key].about}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      {regions && regions.length > 0 && image && (
        <Card className="space-y-6">
          <h2 className="font-display text-2xl font-light">Facial map</h2>
          <FacialMap
            src={photoUrl}
            width={image.width}
            height={image.height}
            regions={regions as MapRegion[]}
            zoneMetrics={zoneMetrics}
          />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-display text-2xl font-light">Recommendations</h2>
          <p className="text-muted">
            Recommendations appear once a qualified professional has approved AEVORO&apos;s recommendation rules. For advice
            now, book a consultation with a skin professional.
          </p>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-display text-2xl font-light">PDF report</h2>
          <p className="text-muted">
            Your AEVORO report for this analysis. It was made once, on the day of the scan, and is never changed.
          </p>
          <ButtonLink variant="secondary" href={`/portal/assessments/${a.id}/report`} download>
            Download PDF
          </ButtonLink>
          {report && (
            <p className="text-xs text-muted">
              Fingerprint <span className="data break-all">{report.sha256.slice(0, 16)}</span>
            </p>
          )}
        </Card>
      </div>

      <p className="text-sm text-muted">
        {ENGINE_NAMES[a.provider] ?? a.provider}, version {a.provider_model_version}. Photo{" "}
        {quality.source === "upload" ? "chosen from the device" : "taken with the camera"}, checked for one face, position,
        angle, sharpness and light, with location data removed. This is an estimate of visible appearance from a photo
        taken on {formatDate(a.assessed_at)}. It is not a medical diagnosis.
      </p>
      <Link href="/portal" className="inline-block text-action underline-offset-4 hover:underline">
        Back to your dashboard
      </Link>
    </div>
  );
}

export default function AssessmentPage(props: PageProps<"/portal/assessments/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading your analysis…</p>}>
      <AssessmentContent {...props} />
    </Suspense>
  );
}
