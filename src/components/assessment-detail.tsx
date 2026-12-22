import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionPlan } from "@/components/action-plan";
import { DermInsights } from "@/components/derm-insights";
import { FacialMap, type MapRegion, type ZoneMetric } from "@/components/facial-map";
import { ShareReport } from "@/components/share-report";
import { SkinConsult } from "@/components/skin-consult";
import { Alert, ButtonLink, Card, Eyebrow, PageTitle } from "@/components/ui";
import { ENGINE_NAMES, ENGINE_SUPPORTED } from "@/lib/engines";
import { firstName, formatDate, formatDateTime } from "@/lib/format";
import { isShowable, LEVELS, METRIC_INFO, readingBand, readingOf, type Level, type MetricKey, type Reading, type Zone } from "@/lib/metrics";
import { loadAnswers, loadRegionFindings } from "@/lib/interpret/load";
import { consultIsLive, consultReport } from "@/lib/report/consult";
import { photoCautions, photoNotesFrom } from "@/lib/photo-notes";
import { whatsappNumber } from "@/lib/phone";
import { reportFileName } from "@/lib/report/file-name";
import { siteOrigin } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sessionLabel, TIMING_LABEL, type Timing } from "@/lib/treatments";

function ScoreBar({ score }: { score: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-titanium/50" aria-hidden="true">
      <div className="h-full rounded-full bg-action" style={{ width: `${Math.max(2, Math.min(100, score))}%` }} />
    </div>
  );
}

/** Three steps: few, some, more visible signs. */
function LevelMeter({ level }: { level: Level }) {
  const filled = LEVELS.indexOf(level) + 1;
  return (
    <div className="flex gap-1" aria-hidden="true">
      {LEVELS.map((l, i) => (
        <span key={l} className={`h-2 flex-1 rounded-full ${i < filled ? "bg-action" : "bg-titanium/50"}`} />
      ))}
    </div>
  );
}

/**
 * One skin analysis: scores, facial map, PDF and photo details. Shared by the customer's own view
 * and the clinic view. Data is read with the viewer's row-level security, so it shows nothing to
 * anyone who may not see this customer.
 */
export async function AssessmentDetail({
  id,
  viewer,
  customerCode,
  isNew = false,
  answered = false,
}: {
  id: string;
  viewer: "customer" | "staff";
  customerCode: string;
  isNew?: boolean;
  answered?: boolean;
}) {
  const supabase = await createClient();
  const { data: a } = await supabase.from("skin_assessments").select("*").eq("id", id).maybeSingle();
  if (!a || a.status !== "completed") notFound();

  const staff = viewer === "staff";
  const [{ data: metrics }, { data: regions }, { data: image }, { data: report }, { data: link }, { data: profile }, origin] = await Promise.all([
    supabase.from("skin_metrics").select("metric_key, zone, score, estimate, category").eq("assessment_id", id),
    supabase.from("facial_analysis_regions").select("zone, outline").eq("assessment_id", id),
    supabase.from("assessment_images").select("storage_path, width, height").eq("assessment_id", id).eq("kind", "capture").maybeSingle(),
    supabase.from("report_documents").select("sha256, generated_at").eq("assessment_id", id).order("version", { ascending: false }).limit(1).maybeSingle(),
    supabase
      .from("treatment_photos")
      .select("timing, session_id, treatment_sessions(session_number, treatment_types(name), clinics(name))")
      .eq("assessment_id", id)
      .maybeSingle(),
    supabase.from("current_profiles").select("full_name, email, mobile, country").eq("customer_id", a.customer_id).maybeSingle(),
    siteOrigin(),
  ]);
  const [{ findings }, answers, { data: scanProfile }] = await Promise.all([
    loadRegionFindings(supabase, id),
    loadAnswers(supabase, id),
    // The profile as it was on the day of the scan: its concerns and the skin type the client chose.
    supabase.from("customer_profiles").select("main_concerns, skin_type").eq("id", a.profile_id).maybeSingle(),
  ]);
  const hasRegions = findings.length > 0;
  const answerCount = Object.keys(answers).length;
  const visit = link as {
    timing: Timing;
    session_id: string;
    treatment_sessions: { session_number: number; treatment_types: { name: string } | null; clinics: { name: string } | null } | null;
  } | null;

  let photoUrl: string | null = null;
  if (image) {
    const { data } = await createAdminClient().storage.from("assessment-images").createSignedUrl(image.storage_path, 300);
    photoUrl = data?.signedUrl ?? null;
  }

  const supported = ENGINE_SUPPORTED[a.provider] ?? [];
  // Only measurements this engine really produces, and never hidden ones such as skin age when it is off.
  const shown = (metrics ?? []).flatMap((m) => {
    const reading = isShowable(m.metric_key, supported) ? readingOf(m) : null;
    return reading ? [{ key: m.metric_key as MetricKey, zone: m.zone as Zone | "whole", reading }] : [];
  });
  const whole = shown.filter((m) => m.zone === "whole");
  const zoneMetrics: ZoneMetric[] = shown
    .filter((m): m is { key: MetricKey; zone: Zone; reading: Reading } => m.zone !== "whole")
    .map((m) => ({ zone: m.zone, key: m.key, reading: m.reading }));
  // AI observations come as levels; measuring engines give scores.
  const levels = whole.some((m) => m.reading.level);
  const cautions = photoCautions(photoNotesFrom(a.provider_result));
  // The consultant-style report: staff always (marked draft), clients once the wording is approved.
  const showConsult = (staff || consultIsLive()) && whole.length > 0;
  const consult = showConsult
    ? consultReport({
        metrics: whole.map((m) => ({ key: m.key, reading: m.reading })),
        zoneMetrics,
        findings,
        mainConcerns: scanProfile?.main_concerns ?? [],
        selfSkinType: scanProfile?.skin_type ?? null,
        photoNotes: cautions,
      })
    : null;
  const quality = a.capture_quality as { source?: string; measures?: { brightness?: number } };

  // Sending the report: a ready message with a secure link (the client signs in), or the PDF itself.
  const pdfHref = `/${staff ? "clinic" : "portal"}/assessments/${a.id}/report`;
  const reportDate = formatDate(a.assessed_at);
  const demoNote = a.is_demo ? " This is a DEMO DATA test report, not a real skin analysis." : "";
  const shareMessage =
    `Hi ${firstName(profile?.full_name ?? a.full_name_at_assessment)}, your AEVORO skin analysis report from ${reportDate} ` +
    `(${a.report_number}) is ready. Sign in to your AEVORO account to view and download it: ${origin}/portal/assessments/${a.id}` +
    demoNote;
  const shareSubject = `${a.is_demo ? "[DEMO DATA] " : ""}Your AEVORO skin analysis report, ${reportDate}`;

  return (
    <div className="space-y-8">
      {answered && <Alert tone="success">Your answers are saved. You can change them at any time.</Alert>}
      {isNew && !a.expires_at && <Alert tone="success">Your analysis is saved as assessment {a.assessment_number}. It will never be changed or replaced.</Alert>}
      {a.expires_at && (
        <Alert tone="info">
          This analysis is not saved. It closes on {formatDateTime(a.expires_at)} and is then deleted with its photo.
          {staff ? "" : " Download the PDF below if you want to keep it."}
        </Alert>
      )}
      {a.is_demo && (
        <Alert tone="demo">
          <strong className="font-semibold">DEMO DATA.</strong> These numbers come from the test engine. They are not an
          analysis of {staff ? "the client's" : "your"} skin and must not be used for any decision.
        </Alert>
      )}

      <div className="space-y-3">
        <Eyebrow>Skin analysis {a.assessment_number}</Eyebrow>
        <PageTitle>{a.full_name_at_assessment}</PageTitle>
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-muted">Date</dt>
            <dd>{formatDateTime(a.assessed_at)}</dd>
          </div>
          <div>
            <dt className="text-muted">Report number</dt>
            <dd className="data">{a.report_number}</dd>
          </div>
          <div>
            <dt className="text-muted">Age at analysis</dt>
            <dd>{a.age_at_assessment}</dd>
          </div>
          <div>
            <dt className="text-muted">Customer ID</dt>
            <dd className="data">{customerCode}</dd>
          </div>
        </dl>
        {visit?.treatment_sessions && (
          <p className="text-sm text-muted">
            Clinic photo at {visit.treatment_sessions.clinics?.name ?? "the clinic"}:{" "}
            <Link
              href={staff ? `/clinic/sessions/${visit.session_id}` : "/portal/treatments"}
              className="text-action underline-offset-4 hover:underline"
            >
              {sessionLabel(visit.treatment_sessions.treatment_types?.name ?? "Treatment", visit.treatment_sessions.session_number)}
            </Link>
            , {TIMING_LABEL[visit.timing].toLowerCase()}
          </p>
        )}
      </div>

      {a.overall_score !== null && (
        <Card className="flex flex-wrap items-baseline gap-4">
          <h2 className="font-display text-2xl font-light">Overall</h2>
          <p className="data text-3xl">{Math.round(Number(a.overall_score))}</p>
          <p className="text-muted">from {ENGINE_NAMES[a.provider]}</p>
        </Card>
      )}

      {consult && <SkinConsult report={consult} draft={!consultIsLive()} />}

      <Card className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-light">{levels ? "AI observations" : "What the photo shows"}</h2>
          <p className="text-sm text-muted">
            {levels
              ? "How visible each sign is in this photo: few, some or more visible signs. An AI model's observations, not measurements."
              : "Scores run from 0 to 100. Higher means fewer visible signs in this photo."}
          </p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {whole.map((m) => (
            <li key={m.key} className="space-y-2 rounded-[var(--radius-md)] border border-line bg-white p-5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium">{METRIC_INFO[m.key].label}</p>
                {m.reading.level ? null : <p className="data text-lg">{Math.round(m.reading.score)}</p>}
              </div>
              {m.reading.level ? <LevelMeter level={m.reading.level} /> : <ScoreBar score={m.reading.score} />}
              <p className="text-sm text-muted">
                <span className={m.reading.level ? "font-medium text-ink" : undefined}>{readingBand(m.reading)}.</span>{" "}
                {METRIC_INFO[m.key].about}
              </p>
            </li>
          ))}
        </ul>
        {cautions.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-medium">About this photo</h3>
            <ul className="space-y-1.5 text-sm text-muted">
              {cautions.map((x) => (
                <li key={x} className="flex gap-3">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-muted" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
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

      {hasRegions && (
        <Card className="space-y-3">
          <h2 className="font-display text-2xl font-light">{staff ? "Client questionnaire" : "A few questions about you"}</h2>
          <p className="text-muted">
            {staff
              ? answerCount
                ? `The client answered ${answerCount} optional ${answerCount === 1 ? "question" : "questions"} for this analysis.`
                : "The client has not answered the optional questions for this analysis."
              : "Optional, about 2 minutes. A photo can't show your habits, so your answers help your report explain what may be affecting your skin. Nothing is guessed."}
          </p>
          {!staff && (
            <ButtonLink variant="secondary" href={`/portal/assessments/${id}/questions`}>
              {answerCount ? "Change my answers" : "Answer the questions"}
            </ButtonLink>
          )}
        </Card>
      )}

      {hasRegions && <DermInsights id={id} staff={staff} />}
      {hasRegions && <ActionPlan id={id} staff={staff} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-display text-2xl font-light">Recommendations</h2>
          <p className="text-muted">
            Recommendations appear once a qualified professional has approved AEVORO&apos;s recommendation rules.
            {staff ? "" : " For advice now, book a consultation with a skin professional."}
          </p>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-display text-2xl font-light">PDF report</h2>
          <p className="text-muted">
            {staff ? "The client's" : "Your"} AEVORO report for this analysis. It was made once, on the day of the scan,
            and is never changed.
          </p>
          <ButtonLink variant="secondary" href={pdfHref} download>
            Download PDF
          </ButtonLink>
          {report && (
            <p className="text-xs text-muted">
              Fingerprint <span className="data break-all">{report.sha256.slice(0, 16)}</span>
            </p>
          )}
          <ShareReport
            pdfHref={pdfHref}
            fileName={reportFileName(a)}
            message={shareMessage}
            subject={shareSubject}
            audience={staff ? "staff" : "customer"}
            contact={
              staff && profile
                ? { whatsapp: whatsappNumber(profile.mobile, profile.country), email: profile.email ?? null }
                : null
            }
          />
        </Card>
      </div>

      <p className="text-sm text-muted">
        {ENGINE_NAMES[a.provider] ?? a.provider}, version {a.provider_model_version}. Photo{" "}
        {quality.source === "upload" ? "chosen from the device" : "taken with the camera"}, checked for one face, position,
        angle, sharpness and light, with location data removed. This {levels ? "describes" : "is an estimate of"} visible
        appearance in a photo taken on {formatDate(a.assessed_at)}. It is not a medical diagnosis.
      </p>
      {staff ? (
        <Link href={`/clinic/customers/${a.customer_id}`} className="inline-block text-action underline-offset-4 hover:underline">
          Back to the client record
        </Link>
      ) : (
        <Link href="/portal" className="inline-block text-action underline-offset-4 hover:underline">
          Back to your dashboard
        </Link>
      )}
    </div>
  );
}

